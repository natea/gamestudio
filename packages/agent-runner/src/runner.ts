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

/** One model an agent offers the signed-in account. */
export interface AgentModel {
  /** What the agent takes as its model. */
  name: string;
  label: string;
  /** What the model is good for, in the agent's own words. */
  about?: string;
  /** The one the agent uses when none is named. */
  isDefault?: boolean;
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
  /** The models to choose from. Empty when the agent can't say. Sends no request to a model. */
  models?(): Promise<AgentModel[]>;
  run(options: AgentRun): Promise<AgentResult>;
}
