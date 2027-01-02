import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, writeJson } from "./files.ts";
import { check, defaultLimits, inspect } from "./inspect.ts";
import { COLORS, pixelate } from "./pixel.ts";
import { unsupported } from "./prompts.ts";
import { dropLooseStandIns, isTaken, modOf, publishTextures, texturePath, texturePlaces, tryStandIns, useProblem } from "./textures.ts";
import {
  type Asset,
  type AssetType,
  type AssetVersion,
  type Limits,
  type Manifest,
  type PixelSize,
  type Provenance,
  StudioError,
  type TextureUse,
} from "./types.ts";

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
  const places = new Set<string>();
  for (const asset of manifest.assets) {
    if (typeof asset?.id !== "string" || !ID.test(asset.id)) bad(`"${asset?.id}" is not a valid asset id`);
    if (seen.has(asset.id)) bad(`"${asset.id}" is listed twice`);
    seen.add(asset.id);
    if (!TYPES.includes(asset.type)) bad(`${asset.id} has the unknown type "${asset.type}"`);
    if (typeof asset.limits?.maxBytes !== "number") bad(`${asset.id} has no limits`);
    if (!Array.isArray(asset.versions)) bad(`${asset.id} has no version list`);
    if (asset.use) {
      const wrong = useProblem(asset.use);
      if (wrong) bad(`${asset.id} ${wrong}`);
      const place = `${asset.use.kind}/${asset.use.name}`;
      if (places.has(place)) bad(`two pictures are for ${place}`);
      places.add(place);
    }
    for (const version of asset.versions) {
      if (typeof version.file !== "string" || version.file !== `assets/versions/${asset.id}/v${version.n}.${version.facts?.format}`)
        bad(`${asset.id} version ${version.n} points to an unexpected file`);
      if (!version.provenance || !Array.isArray(version.provenance.models))
        bad(`${asset.id} version ${version.n} has no record of how it was made`);
      if (asset.use ? version.pixel?.file !== `assets/versions/${asset.id}/v${version.n}.pixel.png` : version.pixel)
        bad(`${asset.id} version ${version.n} points to an unexpected small picture`);
    }
    if (asset.current !== 0 && !asset.versions.some((version) => version.n === asset.current))
      bad(`${asset.id} uses a version that does not exist`);
  }
  return manifest;
}

export function saveManifest(root: string, manifest: Manifest) {
  const mod = modOf(root);
  const before = texturePlaces(root);
  writeJson(manifestPath(root), parseManifest(manifest));
  if (mod) publishTextures(root, mod, before, manifest);
  else publish(root, manifest);
}

/**
 * A web game loads assets by id from public/assets/index.json, which holds only the versions in use.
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
  /** For a mod: where the picture belongs. */
  use?: TextureUse;
}

/** Add or edit planned assets. Existing versions are never touched. */
export function planAssets(root: string, planned: PlannedAsset[]): Manifest {
  const manifest = loadManifest(root);
  const mod = modOf(root);
  for (const plan of planned) {
    const limits = { ...defaultLimits(plan.type), ...plan.limits };
    const asset = manifest.assets.find((one) => one.id === plan.id);
    const use = plan.use ?? asset?.use;
    if (mod && (plan.type !== "texture" || !use)) throw new StudioError("A mod's pictures need an item or block they belong to.");
    if (asset) {
      if (asset.type !== plan.type && asset.versions.length)
        throw new StudioError(`${plan.id} already has files, so its type can't change.`);
      Object.assign(asset, { type: plan.type, purpose: plan.purpose, description: plan.description, limits, ...(mod ? { use } : {}) });
    } else
      manifest.assets.push({
        id: plan.id,
        type: plan.type,
        purpose: plan.purpose,
        description: plan.description,
        limits,
        ...(mod ? { use } : {}),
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

/**
 * Validate a file and make it the asset's current version. Throws, changing nothing, if it fails.
 * A mod's picture also gets its small version, and is not in use yet: the mod is tested with it first.
 */
export function addVersion(root: string, id: string, data: Uint8Array, provenance: Provenance): AssetVersion {
  const manifest = loadManifest(root);
  const asset = getAsset(manifest, id);
  const facts = inspect(data);
  const problems = check(asset.type, facts, asset.limits);
  if (problems.length) throw new StudioError(problems.join(" "));
  if (asset.use) return addPicture(root, manifest, asset, data, provenance, asset.use.size);
  const n = nextVersion(asset);
  const file = `assets/versions/${id}/v${n}.${facts.format}`;
  mkdirSync(join(root, "assets", "versions", id), { recursive: true });
  writeFileSync(join(root, file), data);
  const version = { n, file, facts, provenance };
  asset.versions.push(version);
  asset.current = n;
  saveManifest(root, manifest);
  return version;
}

const nextVersion = (asset: Asset) => Math.max(0, ...asset.versions.map((version) => version.n)) + 1;

function addPicture(
  root: string,
  manifest: Manifest,
  asset: Asset,
  data: Uint8Array,
  provenance: Provenance,
  size: PixelSize,
): AssetVersion {
  const facts = inspect(data);
  if (facts.format !== "png") throw new StudioError("A picture for a mod must be a PNG file.");
  const { kind } = asset.use!;
  const art = pixelate(data, kind, size);
  const n = nextVersion(asset);
  const file = `assets/versions/${asset.id}/v${n}.png`;
  const small = `assets/versions/${asset.id}/v${n}.pixel.png`;
  mkdirSync(join(root, "assets", "versions", asset.id), { recursive: true });
  writeFileSync(join(root, file), data);
  writeFileSync(join(root, small), art.data);
  const step =
    art.data === data
      ? `used as it is, at ${size}×${size}`
      : `${kind === "item" ? "cut out and cropped" : "cropped to a square"}, made ${size}×${size} with at most ${COLORS} colors`;
  const version: AssetVersion = {
    n,
    file,
    facts,
    provenance: { ...provenance, steps: [...provenance.steps, step] },
    pixel: { file: small, size, ...(art.problem ? { problem: art.problem } : {}), ...(art.seam ? { seam: true } : {}) },
  };
  asset.versions.push(version);
  saveManifest(root, manifest);
  return version;
}

/** Makes a mod's picture again at another size, from the kept original. Costs nothing, and like any new version it is tested first. */
export function resizePicture(root: string, id: string, n: number, size: PixelSize): AssetVersion {
  const manifest = loadManifest(root);
  const asset = getAsset(manifest, id);
  const from = asset.versions.find((version) => version.n === n);
  if (!asset.use || !from) throw new StudioError(`${id} has no version ${n}.`);
  if (from.pixel?.size === size) throw new StudioError(`${id} is already ${size}×${size}.`);
  const { steps } = from.provenance;
  return addPicture(root, manifest, asset, readFileSync(join(root, from.file)), { ...from.provenance, steps: steps.slice(0, -1) }, size);
}

/** The size of the next pictures, for a picture that is still a stand-in. */
export function setPictureSize(root: string, id: string, size: PixelSize) {
  const manifest = loadManifest(root);
  const { use } = getAsset(manifest, id);
  if (!use) throw new StudioError(`${id} is not a picture of a mod.`);
  use.size = size;
  saveManifest(root, manifest);
}

/** Use another version, or 0 for the placeholder. */
export function useVersion(root: string, id: string, n: number) {
  const manifest = loadManifest(root);
  const asset = getAsset(manifest, id);
  if (n !== 0 && !asset.versions.some((version) => version.n === n)) throw new StudioError(`${id} has no version ${n}.`);
  asset.current = n;
  // The next picture gets the size of the one the user settled on.
  const size = asset.versions.find((version) => version.n === n)?.pixel?.size;
  if (asset.use && size) asset.use.size = size;
  saveManifest(root, manifest);
}

/**
 * Takes over assets the coding agent listed in assets/plan.json. The user's own edits to the list win.
 * Returns what is wrong with the file, so the agent can fix it.
 */
export function importPlan(root: string): string[] {
  const { plans, problems } = readPlan(root);
  if (!plans || problems.length) return problems;
  const manifest = loadManifest(root);
  const planned = new Set(plans.map((plan) => plan.id));
  // Keep anything that already has files, even when the game stopped using it.
  manifest.assets = manifest.assets.filter((asset) => planned.has(asset.id) || asset.versions.length);
  for (const { id, type, purpose, description, use } of plans) {
    const asset = manifest.assets.find((one) => one.id === id);
    if (!asset)
      manifest.assets.push({
        id,
        type,
        purpose,
        description,
        limits: defaultLimits(type),
        ...(use ? { use } : {}),
        current: 0,
        versions: [],
      });
    // The place follows the mod's code. The size is the user's choice.
    else if (use) asset.use = { ...use, size: asset.use?.size ?? use.size };
  }
  saveManifest(root, manifest);
  const mod = modOf(root);
  if (mod) dropLooseStandIns(root, mod);
  return [];
}

/** Before the agent tests a mod itself: gives newly planned pictures a stand-in. Returns what is wrong with the plan. */
export function tryPlan(root: string): string[] {
  const mod = modOf(root);
  if (!mod) return [];
  const { plans, problems } = readPlan(root);
  if (plans && !problems.length)
    tryStandIns(
      root,
      mod,
      plans.flatMap(({ use }) => (use ? [use] : [])),
    );
  return problems;
}

/** The agent's list, checked. No plans when there is no list. */
function readPlan(root: string): { plans: PlannedAsset[] | null; problems: string[] } {
  const path = join(root, "assets", "plan.json");
  const no = (...problems: string[]) => ({ plans: null, problems });
  if (!existsSync(path)) return no();
  let plans: PlannedAsset[];
  try {
    plans = readJson(path) as PlannedAsset[];
  } catch {
    return no("assets/plan.json is not valid JSON.");
  }
  if (!Array.isArray(plans)) return no("assets/plan.json must be a list.");
  const mod = modOf(root);
  // A mod's list holds only pictures, so it needn't say so.
  if (mod)
    plans = plans.map(
      (plan) =>
        plan && {
          ...plan,
          type: plan.type ?? "texture",
          use: plan.use && { kind: plan.use.kind, name: plan.use.name, size: plan.use.size ?? 16 },
        },
    );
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
  if (problems.length || !mod) return { plans, problems };
  return { plans, problems: modPlanProblems(root, mod, plans) };
}

function modPlanProblems(root: string, mod: string, plans: PlannedAsset[]): string[] {
  const { assets } = loadManifest(root);
  const ids = new Set(plans.map((plan) => plan.id));
  const places = new Map(
    assets.flatMap(({ id, use, versions }) => (use && versions.length && !ids.has(id) ? [[texturePath(mod, use), id]] : [])),
  );
  return plans.flatMap(({ id, type, use, description, purpose }) => {
    const say = (why: string) => [`assets/plan.json: ${id} ${why}.`];
    if (type !== "texture") return say("is not an item or block picture, and a mod can't get anything else. Use one of Minecraft's own");
    const wrong = useProblem(use);
    if (wrong) return say(wrong);
    const no = unsupported({ type, description, purpose, use });
    if (no) return [`assets/plan.json: ${id}: ${no}`];
    const place = texturePath(mod, use!);
    const other = places.get(place);
    if (other) return say(`is for the same ${use!.kind} as ${other}. Give each picture its own name`);
    places.set(place, id);
    const now = assets.find((one) => one.id === id);
    if (now?.versions.length && now.use?.kind !== use!.kind)
      return say("already has pictures, so it can't change between item and block. Plan a new one");
    if (isTaken(root, mod, use!))
      return say(`can't have ${place}, because another picture is there. Use another name, or remove that file`);
    return [];
  });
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
