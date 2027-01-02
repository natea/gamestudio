export type AssetType = "image" | "sprite" | "texture" | "model" | "music" | "sfx" | "voice";
export type Intent = "commercial" | "non-commercial";
export type Engine = "phaser" | "three";

/** Where a mod's picture belongs, and its width and height in pixels. */
export type TextureKind = "item" | "block";
export type PixelSize = 16 | 32;
export interface TextureUse {
  kind: TextureKind;
  /** Its file name in the mod, without `.png`. */
  name: string;
  size: PixelSize;
}

/** One model that had a part in making a file. */
export interface ModelUse {
  role: string;
  model: string;
  weights?: string;
}

/** Technical limits a file must meet before it enters the game. */
export interface Limits {
  maxBytes: number;
  maxWidth?: number;
  maxHeight?: number;
  transparent?: boolean;
  maxTriangles?: number;
  minSeconds?: number;
  maxSeconds?: number;
}

export interface Provenance {
  source: "generated" | "user";
  date: string;
  prompt?: string;
  models: ModelUse[];
  steps: string[];
  jobId?: string;
  /** For files the user supplied. */
  license?: string;
  originalName?: string;
}

export interface AssetVersion {
  n: number;
  /** Path inside the project folder. */
  file: string;
  facts: FileFacts;
  provenance: Provenance;
  /** For a mod's picture: the small one made from `file`, which is the one in the game. */
  pixel?: {
    file: string;
    size: PixelSize;
    /** Why it can't be read at this size. Such a picture is used only when the user says so. */
    problem?: string;
    /** Opposite edges of a block don't fit together. */
    seam?: true;
  };
}

export interface Asset {
  id: string;
  type: AssetType;
  /** What it is for in the game. */
  purpose: string;
  /** What it should look or sound like. */
  description: string;
  limits: Limits;
  /** For a mod: the item or block it is the picture of. */
  use?: TextureUse;
  /** Version number in use, or 0 for the placeholder. */
  current: number;
  versions: AssetVersion[];
}

export interface Manifest {
  version: 1;
  assets: Asset[];
}

export interface FileFacts {
  format: string;
  bytes: number;
  width?: number;
  height?: number;
  transparent?: boolean;
  triangles?: number;
  seconds?: number;
}

export interface Confirmation {
  model: string;
  condition: string;
  date: string;
}

interface AnyProject {
  version: 1;
  id: string;
  name: string;
  description: string;
  intent: Intent;
  created: string;
  confirmations: Confirmation[];
  /** Asset id and version used as the style reference. */
  style?: { asset: string; version: number };
}

/** A game that runs in a browser. Projects from before there were kinds are all of this one. */
export interface WebProject extends AnyProject {
  kind: "web";
  engine: Engine;
  dimension: "2D" | "3D";
}

/** A mod for one version of Minecraft Java Edition, with the Fabric loader. */
export interface ModProject extends AnyProject {
  kind: "minecraft";
  minecraft: {
    /** The mod's id inside the game, such as `fox_whistle`. It never changes, because worlds are saved with it. */
    id: string;
    version: string;
    /** The license players get it under. Chosen by the user before the first release. */
    license?: string;
  };
}

export type ProjectInfo = WebProject | ModProject;
export type Kind = ProjectInfo["kind"];

export class StudioError extends Error {}
