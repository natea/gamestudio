import { type Maker, modelsFor } from "./policy.ts";
import type { RenderRequest } from "./render.ts";
import { type Asset, type AssetType, type ProjectInfo, StudioError } from "./types.ts";

const VISUAL: AssetType[] = ["image", "sprite", "texture", "model"];

/** Things Deepy Prime cannot make yet, with what to do instead. */
export function unsupported(asset: Pick<Asset, "type" | "description" | "purpose">): string | null {
  const text = `${asset.description} ${asset.purpose}`;
  if (asset.type === "model" && /\b(rigged?|rigging|skeleton|skinned|animated|walk cycle|idle animation)\b/i.test(text))
    return "Rigged or animated 3D models can't be generated. Use a static model that the game moves in code, or a sprite.";
  if (asset.type === "sprite" && /\b(sprite ?sheet|animation frames?|walk cycle)\b/i.test(text))
    return "Frame-by-frame animation can't be generated yet. Use one picture that the game moves in code.";
  return null;
}

const ASK: Record<AssetType, (asset: Asset) => string> = {
  sprite: () => "Make one picture of the subject alone, whole and centred, on a plain white background. No shadow, ground, text or border.",
  image: () => "Make one picture that fills the frame. No text, border or watermark.",
  texture: () =>
    "Make one square seamless texture that tiles in both directions, seen straight from above, evenly lit, with no objects, text or shadows.",
  model: () =>
    `First make a reference picture of the object alone on a plain white background, then turn it into one textured 3D model of about 20,000 triangles, the fewest TRELLIS.2 can make.`,
  music: (asset) =>
    `Make one instrumental music loop of about ${seconds(asset, 30)} seconds that can repeat without a clear start or end. No vocals.`,
  sfx: (asset) =>
    `Make one clean sound effect in a file about ${Math.max(2, seconds(asset, 2))} seconds long. Only this sound, close up, with no music, voice or background noise.`,
  voice: () => "Make one spoken line. Say only the words in quotation marks, in the voice described.",
};

/**
 * A list of allowed models is not enough: when its template failed, Deepy picked FLUX.2 Klein for every
 * picture that followed a style. Naming the tool and the template keeps it on a model that may be sold.
 */
const PLAIN = 'For the picture, use gen_image with the template "Z Image Turbo". If it fails, stop and say why. Never use a FLUX model.';
const STYLED =
  'For the picture, use edit_image with the template "Qwen Edit 2511 lighx2v 4 steps" and the attached pictures as its input pictures. If it fails, stop and say why. Never use a FLUX model.';

/** How long a music track is asked to be: half a minute, or less when the asset allows less. */
export const musicSeconds = (asset: Pick<Asset, "limits">) => Math.min(30, asset.limits.maxSeconds ?? 30);
const seconds = (asset: Asset, usual: number) => Math.min(usual, asset.limits.maxSeconds ?? usual);

const FINISH: Record<AssetType, (asset: Asset) => RenderRequest["finish"]> = {
  sprite: (asset) => ({ cutout: true, resize: { longest: longest(asset, 1024) } }),
  image: (asset) => ({ resize: { longest: longest(asset, 2048) } }),
  texture: (asset) => ({ resize: { longest: longest(asset, 1024) } }),
  model: () => undefined,
  music: () => ({ audio: { trim: true, peak_db: -6, format: ".ogg" } }),
  sfx: () => ({ audio: { trim: true, peak_db: -3, format: ".ogg" } }),
  voice: () => ({ audio: { trim: true, peak_db: -3, format: ".ogg" } }),
};

const longest = (asset: Asset, usual: number) => Math.min(usual, asset.limits.maxWidth ?? usual, asset.limits.maxHeight ?? usual);

export const EXPECT: Record<AssetType, RenderRequest["expect"]> = {
  image: "image",
  sprite: "image",
  texture: "image",
  model: "3d",
  music: "audio",
  sfx: "audio",
  voice: "audio",
};

export interface StyleReference {
  name: string;
  data: Uint8Array;
}

/** The full request for one asset. Throws when no model may be used for it yet. */
export function buildRequest(
  jobId: string,
  asset: Asset,
  project: ProjectInfo,
  note?: string,
  style?: StyleReference,
  references: StyleReference[] = [],
  maker?: Maker,
): RenderRequest {
  const no = unsupported(asset);
  if (no) throw new StudioError(no);
  const { names, blockedBy } = modelsFor(asset.type, project, maker);
  if (!names.length) throw new StudioError(blockedBy[0]!.reason);
  const visual = VISUAL.includes(asset.type);
  // Only pictures can be references, and only for pictures.
  const shown = visual ? references.slice(0, 3) : [];
  const lines = [
    `For the game "${project.name}", make: ${asset.description}`,
    `It is used as: ${asset.purpose}.`,
    ASK[asset.type](asset),
    note ? `Change from the last version: ${note}` : "",
    style && visual
      ? "Match the colors, line work and level of detail of the attached style reference. Its subject must not appear anywhere in the new picture unless it is asked for above."
      : "",
    shown.length
      ? `The user attached ${shown.length === 1 ? "a reference picture" : `${shown.length} reference pictures`} showing what they want. Take from ${shown.length === 1 ? "it" : "them"} only what the change above asks for, and keep the subject and framing described above.`
      : "",
  ];
  const instructions = [
    `Use only these models: ${names.join(", ")}. If one is missing, stop and say so instead of using another.`,
    visual ? (style || shown.length ? STYLED : PLAIN) : "",
    asset.type === "model" ? 'Use the 3D template "Studio TRELLIS.2 + TRELLIS.2 Texture". Never use SUPRA-Tex.' : "",
    asset.type === "sprite" ? "Do not remove the background yourself; that happens afterwards." : "",
    "Work without asking questions. Make exactly one result and accept the first that is complete.",
    "Do not write, edit or rebuild files with code.",
  ];
  return {
    id: jobId,
    project: project.id,
    prompt: lines.filter(Boolean).join("\n"),
    instructions: instructions.filter(Boolean).join("\n"),
    expect: EXPECT[asset.type],
    intent: project.intent,
    finish: FINISH[asset.type](asset),
    media: [
      ...(style && visual ? [{ name: style.name, title: "style reference", data: Buffer.from(style.data).toString("base64") }] : []),
      ...shown.map((one, at) => ({ name: one.name, title: `reference ${at + 1}`, data: Buffer.from(one.data).toString("base64") })),
    ],
    asset: {
      type: asset.type,
      description: asset.description,
      purpose: asset.purpose,
      note,
      width: asset.limits.maxWidth,
      height: asset.limits.maxHeight,
      maxSeconds: asset.limits.maxSeconds,
      seconds: asset.type === "music" ? musicSeconds(asset) : undefined,
      maxBytes: asset.limits.maxBytes,
    },
  };
}
