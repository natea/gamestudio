import type { AssetType, Intent, ModelUse } from "./types.ts";

/** `higgsfield` is the API key and its balance. `higgsfield-plan` is the Higgsfield CLI and the plan's credits. */
export type MakerId = "wangp" | "higgsfield" | "higgsfield-plan" | "elevenlabs";

/** The only door to rendering. Nothing outside a provider knows about WanGP. */
export interface RenderProvider {
  /** Which maker this is, kept with each job so it is always asked at the right place. Missing means WanGP. */
  readonly maker?: MakerId;
  /** Every file costs money, so nothing is made without the user's approval. */
  readonly paid?: boolean;
  /** As the user's plan stands, what this makes may be used only in games that are not sold. */
  readonly limited?: boolean;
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
  balance?: { credits: number; usd?: number };
  /** The name of the user's plan, for makers that have plans. */
  plan?: string;
  /** This plan's files may be used only in games that are not sold. */
  nonCommercial?: true;
  /** Whether this plan can make music, for makers where not every plan can. */
  music?: boolean;
  /** The most one picture costs, for makers that can tell. */
  price?: { usd: number };
}

export interface RenderRequest {
  id: string;
  project: string;
  prompt: string;
  instructions: string;
  expect: "image" | "audio" | "3d";
  /** Whether the game is sold, for makers whose plans differ in what they allow. */
  intent?: Intent;
  finish?: { cutout?: true; resize?: { longest: number }; audio?: { trim?: boolean; peak_db?: number; format?: string } };
  media?: { name: string; title: string; data: string }[];
  /** For makers that take a model and settings instead of written instructions. */
  asset?: {
    type: AssetType;
    description: string;
    purpose?: string;
    note?: string;
    width?: number;
    height?: number;
    maxSeconds?: number;
    /** How long a music track is asked to be. */
    seconds?: number;
    maxBytes?: number;
    /** How to draw it, when that isn't the usual way for its type. */
    ask?: string;
  };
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
