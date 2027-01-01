import type { AgentId } from "./agents.ts";

export interface AgentStatus {
  id: AgentId;
  ready: boolean;
  /** What to do when it is not ready. */
  reason: string;
  name: string;
  version?: string;
  /** Worth knowing when it is ready, such as the model server it will use. */
  note?: string;
}

export interface AgentEvent {
  kind: "text" | "action";
  text: string;
}

export interface AgentRun {
  root: string;
  prompt: string;
  /** A folder outside the project the agent may read, and never write. */
  reads?: string;
  /** Continue an earlier conversation. */
  session?: string;
  signal: AbortSignal;
  onEvent(event: AgentEvent): void;
}

export interface AgentResult {
  ok: boolean;
  summary: string;
  session?: string;
  error?: string;
}

/** A coding agent installed on this computer. The user's own account pays for it. */
export interface AgentRunner {
  detect(): Promise<AgentStatus>;
  run(options: AgentRun): Promise<AgentResult>;
}
