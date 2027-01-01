import policy from "../policy/models.json";
import type { MakerId, RenderProvider } from "./render.ts";
import { type Asset, type AssetType, type AssetVersion, type Intent, type ModelUse, type ProjectInfo, StudioError } from "./types.ts";

export interface PolicyModel {
  id: string;
  name: string;
  /** WanGP model names this entry covers. A name ending in * covers everything that starts with it. */
  match: string[];
  class: "allowed" | "conditional" | "blocked";
  license: string;
  link: string;
  reviewed: string;
  terms?: string;
  notice?: string;
  conditions?: { id: string; text: string }[];
}

export interface Policy {
  version: number;
  reviewed_by: { who: string; date: string }[];
  models: PolicyModel[];
}

export const defaultPolicy = policy as Policy;

export interface Finding {
  model: string;
  role: string;
  reason: string;
  link?: string;
  /** Conditions the user could confirm to clear this finding. */
  conditions?: { id: string; text: string }[];
  modelId?: string;
}

export function findModel(name: string, from: Policy = defaultPolicy): PolicyModel | undefined {
  // Exact names win, so a broad pattern can never loosen or tighten a specific entry.
  return (
    from.models.find((model) => model.match.includes(name)) ??
    from.models.find((model) => model.match.some((match) => match.endsWith("*") && name.startsWith(match.slice(0, -1))))
  );
}

const unmet = (model: PolicyModel, project: Pick<ProjectInfo, "confirmations">) =>
  (model.conditions ?? []).filter(
    (condition) => !project.confirmations.some((one) => one.model === model.id && one.condition === condition.id),
  );

/** What stops these models from being used in this project. Empty means nothing does. */
export function evaluateModels(
  models: ModelUse[],
  project: Pick<ProjectInfo, "intent" | "confirmations">,
  from: Policy = defaultPolicy,
): Finding[] {
  if (!models.length)
    return [{ model: "unknown", role: "generation", reason: "The render host could not say which models made this file." }];
  const findings: Finding[] = [];
  for (const used of models) {
    if (used.model.startsWith("unknown")) {
      findings.push({ ...used, reason: `The render host could not say which model did the ${used.role}.` });
      continue;
    }
    if (project.intent === "non-commercial") continue;
    const known = findModel(used.model, from);
    if (!known) findings.push({ ...used, reason: `${used.model} has no reviewed license, so it can't be used in a game you sell.` });
    else if (known.class === "blocked")
      findings.push({
        ...used,
        modelId: known.id,
        link: known.link,
        reason: `${known.name} (${known.license}): ${known.terms ?? "not for commercial use."}`,
      });
    else if (known.class === "conditional" && unmet(known, project).length)
      findings.push({
        ...used,
        modelId: known.id,
        link: known.link,
        conditions: unmet(known, project),
        reason: `${known.name} can only be used in a game you sell once you confirm its conditions.`,
      });
  }
  return findings;
}

export function evaluateVersion(version: AssetVersion, project: ProjectInfo, from: Policy = defaultPolicy): Finding[] {
  const { provenance } = version;
  if (provenance.source === "generated") return evaluateModels(provenance.models, project, from);
  if (project.intent === "commercial" && !provenance.license?.trim())
    return [{ model: "your file", role: "source", reason: "Add the license of this file before selling the game." }];
  return [];
}

/** Every asset in use that must be replaced or cleared before release. */
export function releaseProblems(assets: Asset[], project: ProjectInfo, from: Policy = defaultPolicy) {
  return assets.flatMap((asset) => {
    const version = asset.versions.find((one) => one.n === asset.current);
    const findings = version ? evaluateVersion(version, project, from) : [];
    return findings.length ? [{ asset: asset.id, version: asset.current, findings }] : [];
  });
}

/** The models asked for, per asset type. Results are still checked: an instruction is not a guarantee. */
const WANTED: Record<AssetType, string[]> = {
  image: ["z-image-turbo", "qwen-image"],
  sprite: ["z-image-turbo", "qwen-image"],
  texture: ["z-image-turbo", "qwen-image"],
  model: ["z-image-turbo", "trellis-2"],
  music: ["ace-step-1.5"],
  sfx: ["stable-audio-3"],
  voice: ["qwen3-tts"],
};

/** What a maker other than WanGP makes a type with. */
const WANTED_AT: Partial<Record<MakerId, Partial<Record<AssetType, string[]>>>> = {
  elevenlabs: { sfx: ["elevenlabs-sound-effects-v3"], music: ["elevenlabs-music"] },
};

/** What a maker makes a type with while the user's plan there allows games that are not sold only. */
const WANTED_LIMITED: typeof WANTED_AT = {
  elevenlabs: { sfx: ["elevenlabs-sound-effects-v3-free"] },
};

/** Who makes a type: a maker's name, or the maker itself, which also knows what the user's plan allows. */
export type Maker = MakerId | Pick<RenderProvider, "maker" | "limited">;

/** Models a job may request from the maker of this type, or the conditions that must be confirmed before it can run at all. */
export function modelsFor(
  type: AssetType,
  project: ProjectInfo,
  by?: Maker,
  from: Policy = defaultPolicy,
): { names: string[]; blockedBy: Finding[] } {
  const names: string[] = [];
  const blockedBy: Finding[] = [];
  const { maker, limited } = typeof by === "string" ? { maker: by, limited: false } : (by ?? {});
  const wanted = maker && ((limited && WANTED_LIMITED[maker]?.[type]) || WANTED_AT[maker]?.[type]);
  for (const id of wanted || WANTED[type]) {
    const model = from.models.find((one) => one.id === id);
    if (!model) throw new StudioError(`The license list has no entry for ${id}.`);
    const findings = evaluateModels([{ role: "generation", model: model.match[0]! }], project, from);
    if (findings.length) blockedBy.push(...findings);
    else names.push(model.name);
  }
  return { names, blockedBy: names.length ? [] : blockedBy };
}

export function confirmCondition(project: ProjectInfo, modelId: string, conditionId: string, date: string, from: Policy = defaultPolicy) {
  const model = from.models.find((one) => one.id === modelId);
  if (!model?.conditions?.some((condition) => condition.id === conditionId))
    throw new StudioError("That license condition does not exist.");
  if (!project.confirmations.some((one) => one.model === modelId && one.condition === conditionId))
    project.confirmations.push({ model: modelId, condition: conditionId, date });
}

export const parseIntent = (value: unknown): Intent => (value === "non-commercial" ? "non-commercial" : "commercial");
