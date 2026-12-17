import type { ModelUse } from "./types.ts";

/** The only door to rendering. Nothing outside a provider knows about WanGP. */
export interface RenderProvider {
  health(): Promise<HostHealth>;
  /** Submitting the same id again returns the original job. */
  submit(request: RenderRequest): Promise<RenderJob>;
  /** The job's state, with events newer than `after`. */
  events(id: string, after: number): Promise<RenderJob>;
  cancel(id: string): Promise<RenderJob>;
  download(id: string, file: number): Promise<Uint8Array>;
}

export interface HostHealth {
  ready: boolean;
  /** What to change when it is not ready. */
  reason: string;
  version: string;
  gpu: string;
  /** Set when the version has not been tested. */
  warning?: string;
}

export interface RenderRequest {
  id: string;
  project: string;
  prompt: string;
  instructions: string;
  expect: "image" | "audio" | "3d";
  finish?: { cutout?: true; resize?: { longest: number }; audio?: { trim?: boolean; peak_db?: number; format?: string } };
  media?: { name: string; title: string; data: string }[];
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
