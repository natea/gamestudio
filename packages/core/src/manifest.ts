import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, writeJson } from "./files.ts";
import { check, defaultLimits, inspect } from "./inspect.ts";
import { type Asset, type AssetType, type AssetVersion, type Limits, type Manifest, type Provenance, StudioError } from "./types.ts";

export const TYPES: AssetType[] = ["image", "sprite", "texture", "model", "music", "sfx", "voice"];
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const manifestPath = (root: string) => join(root, "assets", "manifest.json");

export function loadManifest(root: string): Manifest {
  if (!existsSync(manifestPath(root))) return { version: 1, assets: [] };
  return parseManifest(readJson(manifestPath(root)));
}

/** Rejects anything that could break the game or point outside the project. */
export function parseManifest(value: unknown): Manifest {
  const bad = (why: string): never => {
    throw new StudioError(`assets/manifest.json is not usable: ${why}.`);
  };
  const manifest = value as Manifest;
  if (manifest?.version !== 1 || !Array.isArray(manifest.assets)) bad("it needs version 1 and a list of assets");
  const seen = new Set<string>();
  for (const asset of manifest.assets) {
    if (typeof asset?.id !== "string" || !ID.test(asset.id)) bad(`"${asset?.id}" is not a valid asset id`);
    if (seen.has(asset.id)) bad(`"${asset.id}" is listed twice`);
    seen.add(asset.id);
    if (!TYPES.includes(asset.type)) bad(`${asset.id} has the unknown type "${asset.type}"`);
    if (typeof asset.limits?.maxBytes !== "number") bad(`${asset.id} has no limits`);
    if (!Array.isArray(asset.versions)) bad(`${asset.id} has no version list`);
    for (const version of asset.versions) {
      if (typeof version.file !== "string" || version.file !== `assets/versions/${asset.id}/v${version.n}.${version.facts?.format}`)
        bad(`${asset.id} version ${version.n} points to an unexpected file`);
      if (!version.provenance || !Array.isArray(version.provenance.models))
        bad(`${asset.id} version ${version.n} has no record of how it was made`);
    }
    if (asset.current !== 0 && !asset.versions.some((version) => version.n === asset.current))
      bad(`${asset.id} uses a version that does not exist`);
  }
  return manifest;
}

export function saveManifest(root: string, manifest: Manifest) {
  writeJson(manifestPath(root), parseManifest(manifest));
  publish(root, manifest);
}

/**
 * The game loads assets by id from public/assets/index.json, which holds only the versions in use.
 * Prompts, records and old versions stay out of the built game.
 */
export function publish(root: string, manifest: Manifest) {
  const folder = join(root, "public", "assets");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const index: Record<string, { type: AssetType; file: string | null; purpose: string }> = {};
  for (const asset of manifest.assets) {
    const version = asset.versions.find((one) => one.n === asset.current);
    const name = version ? `${asset.id}.${version.facts.format}` : null;
    if (version && name) copyFileSync(join(root, version.file), join(folder, name));
    index[asset.id] = { type: asset.type, file: name, purpose: asset.purpose };
  }
  writeJson(join(folder, "index.json"), index);
}

export interface PlannedAsset {
  id: string;
  type: AssetType;
  purpose: string;
  description: string;
  limits?: Partial<Limits>;
}

/** Add or edit planned assets. Existing versions are never touched. */
export function planAssets(root: string, planned: PlannedAsset[]): Manifest {
  const manifest = loadManifest(root);
  for (const plan of planned) {
    const limits = { ...defaultLimits(plan.type), ...plan.limits };
    const asset = manifest.assets.find((one) => one.id === plan.id);
    if (asset) {
      if (asset.type !== plan.type && asset.versions.length)
        throw new StudioError(`${plan.id} already has files, so its type can't change.`);
      Object.assign(asset, { type: plan.type, purpose: plan.purpose, description: plan.description, limits });
    } else
      manifest.assets.push({
        id: plan.id,
        type: plan.type,
        purpose: plan.purpose,
        description: plan.description,
        limits,
        current: 0,
        versions: [],
      });
  }
  saveManifest(root, manifest);
  return manifest;
}

export function removeAsset(root: string, id: string) {
  const manifest = loadManifest(root);
  getAsset(manifest, id);
  manifest.assets = manifest.assets.filter((asset) => asset.id !== id);
  saveManifest(root, manifest);
}

export function getAsset(manifest: Manifest, id: string): Asset {
  const asset = manifest.assets.find((one) => one.id === id);
  if (!asset) throw new StudioError(`There is no asset called ${id}.`);
  return asset;
}

/** Validate a file and make it the asset's current version. Throws, changing nothing, if it fails. */
export function addVersion(root: string, id: string, data: Uint8Array, provenance: Provenance): AssetVersion {
  const manifest = loadManifest(root);
  const asset = getAsset(manifest, id);
  const facts = inspect(data);
  const problems = check(asset.type, facts, asset.limits);
  if (problems.length) throw new StudioError(problems.join(" "));
  const n = Math.max(0, ...asset.versions.map((version) => version.n)) + 1;
  const file = `assets/versions/${id}/v${n}.${facts.format}`;
  mkdirSync(join(root, "assets", "versions", id), { recursive: true });
  writeFileSync(join(root, file), data);
  const version = { n, file, facts, provenance };
  asset.versions.push(version);
  asset.current = n;
  saveManifest(root, manifest);
  return version;
}

/** Use another version, or 0 for the placeholder. */
export function useVersion(root: string, id: string, n: number) {
  const manifest = loadManifest(root);
  const asset = getAsset(manifest, id);
  if (n !== 0 && !asset.versions.some((version) => version.n === n)) throw new StudioError(`${id} has no version ${n}.`);
  asset.current = n;
  saveManifest(root, manifest);
}

/**
 * Takes over assets the coding agent listed in assets/plan.json. The user's own edits to the list win.
 * Returns what is wrong with the file, so the agent can fix it.
 */
export function importPlan(root: string): string[] {
  const path = join(root, "assets", "plan.json");
  if (!existsSync(path)) return [];
  let plans: PlannedAsset[];
  try {
    plans = readJson(path) as PlannedAsset[];
  } catch {
    return ["assets/plan.json is not valid JSON."];
  }
  if (!Array.isArray(plans)) return ["assets/plan.json must be a list."];
  const problems = plans.flatMap((plan) =>
    typeof plan?.id === "string" &&
    ID.test(plan.id) &&
    TYPES.includes(plan.type) &&
    typeof plan.purpose === "string" &&
    typeof plan.description === "string" &&
    plan.description.trim()
      ? []
      : [`assets/plan.json: ${JSON.stringify(plan)?.slice(0, 120)} needs a valid id, type, purpose and description.`],
  );
  if (problems.length) return problems;
  const manifest = loadManifest(root);
  const planned = new Set(plans.map((plan) => plan.id));
  // Keep anything that already has files, even when the game stopped using it.
  manifest.assets = manifest.assets.filter((asset) => planned.has(asset.id) || asset.versions.length);
  for (const { id, type, purpose, description } of plans)
    if (!manifest.assets.some((asset) => asset.id === id))
      manifest.assets.push({ id, type, purpose, description, limits: defaultLimits(type), current: 0, versions: [] });
  saveManifest(root, manifest);
  return [];
}

/** The coding agent's request for a new version of an asset that already exists. */
export interface RedoRequest {
  id: string;
  note: string;
  description?: string;
  /** Project-relative paths of pictures the user attached. */
  references: string[];
}

/**
 * Reads assets/redo.json. A file the agent got wrong is left for it to fix, with what is wrong.
 * A good one is removed, so the same request is never carried out twice.
 */
export function takeRedoRequests(root: string): { requests: RedoRequest[]; problems: string[] } {
  const path = join(root, "assets", "redo.json");
  if (!existsSync(path)) return { requests: [], problems: [] };
  let list: unknown;
  try {
    list = readJson(path);
  } catch {
    return { requests: [], problems: ["assets/redo.json is not valid JSON."] };
  }
  if (!Array.isArray(list)) return { requests: [], problems: ["assets/redo.json must be a list."] };
  const problems = list.flatMap((item: Partial<RedoRequest> | null) =>
    typeof item?.id === "string" &&
    typeof item.note === "string" &&
    item.note.trim() &&
    (item.description === undefined || (typeof item.description === "string" && item.description.trim())) &&
    (item.references === undefined || (Array.isArray(item.references) && item.references.every((one) => typeof one === "string")))
      ? []
      : [`assets/redo.json: ${JSON.stringify(item)?.slice(0, 120)} needs an id and a note, and references must be a list of paths.`],
  );
  if (problems.length) return { requests: [], problems };
  rmSync(path);
  return {
    requests: (list as RedoRequest[]).map(({ id, note, description, references }) => ({
      id,
      note: note.trim(),
      ...(description ? { description: description.trim() } : {}),
      references: references ?? [],
    })),
    problems: [],
  };
}
