import type { AssetType, ModelUse } from "./types.ts";

/** `higgsfield` is the API key and its balance. `higgsfield-plan` is the Higgsfield CLI and the plan's credits. */
export type MakerId = "wangp" | "higgsfield" | "higgsfield-plan";

/** The only door to rendering. Nothing outside a provider knows about WanGP. */
export interface RenderProvider {
  /** Which maker this is, kept with each job so it is always asked at the right place. Missing means WanGP. */
  readonly maker?: MakerId;
  /** Every file costs money, so nothing is made without the user's approval. */
  readonly paid?: boolean;
  health(): Promise<HostHealth>;
  /** Submitting the same id again returns the original job. */
  submit(request: RenderRequest): Promise<RenderJob>;
  /** The job's state, with events newer than `after`. */
  events(id: string, after: number): Promise<RenderJob>;
  cancel(id: string): Promise<RenderJob>;
  download(id: string, file: number): Promise<Uint8Array>;
}

export interface HostHealth {
  /** The sign-in was refused. Trying again by itself would only lock the user out. */
  refused?: boolean;
  ready: boolean;
  /** What to change when it is not ready. */
  reason: string;
  version: string;
  gpu: string;
  /** Set when the version has not been tested. */
  warning?: string;
  /** What is left to spend, for makers that charge per file. */
  balance?: { credits: number; usd: number };
  /** The most one picture costs, for makers that can tell. */
  price?: { usd: number };
}

export interface RenderRequest {
  id: string;
  project: string;
  prompt: string;
  instructions: string;
  expect: "image" | "audio" | "3d";
  finish?: { cutout?: true; resize?: { longest: number }; audio?: { trim?: boolean; peak_db?: number; format?: string } };
  media?: { name: string; title: string; data: string }[];
  /** For makers that take a model and settings instead of written instructions. */
  asset?: { type: AssetType; description: string; note?: string; width?: number; height?: number };
}

export interface RenderJob {
  id: string;
  state: "queued" | "running" | "ready" | "failed" | "cancelled";
  progress: { text: string; percent: number | null } | null;
  seconds: number;
  gpu: string;
  error: string | null;
  events: { n: number; at: string; text: string }[];
  files: { index: number; models: ModelUse[]; prompt?: string | null; steps?: string[] }[];
  result: { file: number; models: ModelUse[] } | null;
}

/** The host could not be reached. The job may well still be running there. */
export class HostUnreachable extends Error {}
/** The host answered, and does not have this job. */
export class JobNotFound extends Error {}
