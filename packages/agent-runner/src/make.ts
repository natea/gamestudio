import type { AgentId } from "./agents.ts";
import { ClaudeRunner } from "./claude.ts";
import type { CliRunner, RunnerOptions } from "./cli.ts";
import { CodexRunner } from "./codex.ts";
import { GeminiRunner } from "./gemini.ts";
import { GrokRunner } from "./grok.ts";
import { OpenCodeRunner } from "./opencode.ts";

const MAKERS: Record<AgentId, new (options: RunnerOptions) => CliRunner> = {
  claude: ClaudeRunner,
  codex: CodexRunner,
  opencode: OpenCodeRunner,
  gemini: GeminiRunner,
  grok: GrokRunner,
};

/** The runner for one supported agent. */
export const makeRunner = (id: AgentId, options: RunnerOptions): CliRunner => new MAKERS[id](options);
