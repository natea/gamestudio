import { type AgentId, type AgentInfo, agentInfo, notReady } from "./agents.ts";
import { isModelName, type ModelChoice } from "./models.ts";
import { cleanEnv, type Finished, runProgram } from "./process.ts";
import type { AgentEvent, AgentModel, AgentResult, AgentRun, AgentRunner, AgentStatus } from "./runner.ts";

/** What a tool call does, whatever the agent calls the tool. */
export type Tool =
  | { kind: "read"; file?: string }
  | { kind: "write"; file?: string }
  | { kind: "search" }
  | { kind: "skill"; name?: string }
  | { kind: "command"; command: string }
  | { kind: "other" };

const base = (path: unknown) =>
  String(path ?? "")
    .split(/[\\/]/)
    .at(-1);

/** One mapping for the tool names of every supported agent. */
export function toolFrom(name: string, input: Record<string, unknown> = {}): Tool {
  const file = (input.file_path ?? input.filePath ?? input.path ?? input.absolute_path ?? input.file) as string | undefined;
  const tool = name.toLowerCase();
  if (/^(read|read_file|read_many_files|view|view_file|open_file)$/.test(tool)) return { kind: "read", file };
  if (/^(write|edit|multiedit|multi_edit|write_file|replace|edit_file|create_file|apply_patch|patch|str_replace\w*)$/.test(tool))
    return { kind: "write", file };
  if (/^(glob|grep|ls|list|list_directory|search\w*|find\w*|grep_search|codebase_search)$/.test(tool)) return { kind: "search" };
  if (/^(skill|activate_skill|use_skill)$/.test(tool)) return { kind: "skill", name: String(input.skill ?? input.name ?? input.id ?? "") };
  if (/^(bash|shell|run_shell_command|exec|exec_command|terminal|run_command|command)$/.test(tool))
    return { kind: "command", command: String(input.command ?? input.cmd ?? "") };
  return { kind: "other" };
}

/** The command inside a shell wrapper such as `zsh -lc 'cat note.txt'`. */
const unwrap = (command: string) => {
  const found = command.match(/^\S*\b(?:ba|z)?sh\s+-l?c\s+(?:(['"])([\s\S]*)\1|(\S+))$/);
  return found ? (found[2] ?? found[3] ?? command) : command;
};

/** Plain words for what the agent is doing. */
export function describe(tool: Tool): string {
  if (tool.kind === "read" && /\.png$/i.test(tool.file ?? "")) return "Looking at a screenshot of the game";
  if (tool.kind === "read") return `Reading ${base(tool.file)}`;
  if (tool.kind === "write") return `Writing ${base(tool.file)}`;
  if (tool.kind === "search") return "Searching the project";
  if (tool.kind === "skill") return `Using the ${tool.name} guide`;
  if (tool.kind === "command") {
    const command = unwrap(tool.command.trim());
    if (/playtest/.test(command)) return "Playing the game to test it";
    if (/\bbuild\b/.test(command)) return "Building the game";
    const read = command.match(/^(?:cat|head|tail|nl|sed -n \S+)\s+(?:-\S+\s+)*['"]?([^\s'"|;&>]+)/);
    if (read) return describe({ kind: "read", file: read[1] });
    const written = command.match(/[^>]>\s*['"]?([^\s'"|;&>]+)['"]?\s*$/);
    if (written) return describe({ kind: "write", file: written[1] });
    if (/^(rg|grep|find|ls|fd|tree)\b/.test(command)) return "Searching the project";
  }
  return "Working";
}

const SIGNED_OUT = /not (logged|signed) in|log ?in first|sign ?in|unauthori[sz]ed|authenticat|api[ _-]?key|\b401\b/i;

/** Collects one run's events into the studio's own, the same way for every agent. */
export class Stream {
  readonly result: AgentResult = { ok: false, summary: "" };
  private done = false;
  private buffer = "";
  private last = "";
  private problem = "";

  constructor(private tell: (event: AgentEvent) => void) {}

  session(id: unknown) {
    if (typeof id === "string" && id) this.result.session = id;
  }
  /** Part of a message that arrives in pieces. */
  delta(text: unknown) {
    if (typeof text === "string") this.buffer += text;
  }
  flush() {
    const text = this.buffer.trim();
    this.buffer = "";
    if (!text) return;
    this.tell({ kind: "text", text });
    this.last = text;
  }
  text(text: unknown) {
    this.delta(text);
    this.flush();
  }
  action(tool: Tool) {
    this.flush();
    this.tell({ kind: "action", text: describe(tool) });
  }
  /** An error the agent may still recover from. */
  warn(message: unknown) {
    if (typeof message === "string" && message) this.problem = message;
  }
  succeed(summary?: unknown) {
    this.flush();
    this.done = true;
    this.result.ok = true;
    this.result.summary = typeof summary === "string" && summary.trim() ? summary.trim() : this.last;
    delete this.result.error;
  }
  fail(error: unknown) {
    this.flush();
    this.done = true;
    this.result.ok = false;
    this.result.error = typeof error === "string" && error.trim() ? error.trim() : this.problem || "The coding agent stopped.";
  }

  /** `needsResult`: the agent always ends with a result event, so ending without one is a failure. */
  finish(finished: Finished, info: AgentInfo, needsResult: boolean): AgentResult {
    this.flush();
    if (!this.done) {
      if (finished.code === 0 && !needsResult && !this.problem) this.succeed();
      else this.fail(this.problem || finished.err.trim().slice(-600) || `${info.name} ended early (${finished.code}).`);
    }
    if (!this.result.ok && SIGNED_OUT.test(this.result.error ?? "")) this.result.error += ` ${info.signIn}`;
    return this.result;
  }
}

export interface RunnerOptions {
  /** How to start the agent, when it is not its usual program. */
  command?: string[];
  /** A folder with the `bun` and `playtest` commands the agent may run. The studio also keeps the agents' settings here. */
  tools: string;
  /** The model to use instead of the agent's own default. */
  model?: ModelChoice;
}

/** The files only the studio writes. Adapters pass these to their agent's own limits, as tightly as it allows. */
export const PROTECTED = [
  "studio.json",
  "assets/manifest.json",
  "assets/versions/**",
  "public/assets/**",
  ".studio/**",
  ".claude/**",
  ".agents/**",
  ".cursor/**",
  "CLAUDE.md",
  "AGENTS.md",
  "GEMINI.md",
];

/** A coding agent run headless in the game's folder, reading its events line by line. */
export abstract class CliRunner implements AgentRunner {
  readonly info: AgentInfo;
  protected command: string[];
  protected env: Record<string, string>;
  protected tools: string;
  protected model?: ModelChoice;
  /** Ending without a result event is a failure. */
  protected needsResult = true;

  constructor(id: AgentId, options: RunnerOptions) {
    this.info = agentInfo(id);
    this.command = options.command ?? this.info.program;
    this.tools = options.tools;
    this.model = options.model;
    this.env = cleanEnv({ PATH: `${options.tools}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}` }, this.info.env);
  }

  protected ask(...args: string[]) {
    return runProgram([...this.command, ...args], { cwd: process.cwd(), env: this.env, signal: AbortSignal.timeout(20000) });
  }

  /** Every supported agent takes the model the same way. */
  protected modelArgs(): string[] {
    return this.model ? ["--model", this.model.model] : [];
  }

  /** Whether the agent has a saved sign-in. Never starts a sign-in. */
  protected abstract signedIn(): Promise<boolean>;
  protected abstract start(run: AgentRun): { args: string[]; input?: string; env?: Record<string, string> };
  protected abstract read(event: Record<string, unknown>, stream: Stream): void;

  async detect(): Promise<AgentStatus> {
    const { id, name } = this.info;
    let version: string;
    try {
      const run = await this.ask("--version");
      if (run.code !== 0) return { id, ready: false, name, reason: notReady(id, "install") };
      version = `${run.out}\n${run.err}`.match(/\d+\.\d+[\w.-]*/)?.[0] ?? run.out.trim().split(/\s+/)[0] ?? "";
    } catch {
      return { id, ready: false, name, reason: notReady(id, "install") };
    }
    const signed = await this.signedIn().catch(() => false);
    return { id, ready: signed, name, version, reason: signed ? "" : notReady(id, "sign-in") };
  }

  /** What the agent itself lists. Agents without a way to ask keep this. */
  protected async listModels(): Promise<AgentModel[]> {
    return [];
  }

  /** None of these lists is a promise of the agent's makers, so anything unexpected only means there is no list. */
  async models(): Promise<AgentModel[]> {
    const found = await this.listModels().catch(() => []);
    return found.filter((one) => typeof one.name === "string" && isModelName(one.name) && typeof one.label === "string");
  }

  async run(options: AgentRun): Promise<AgentResult> {
    const stream = new Stream(options.onEvent);
    const { args, input, env } = this.start(options);
    const finished = await runProgram([...this.command, ...args], {
      cwd: options.root,
      env: { ...this.env, ...env },
      signal: options.signal,
      input,
      onLine: (line) => {
        let event: unknown;
        try {
          event = JSON.parse(line);
        } catch {
          return;
        }
        if (event && typeof event === "object" && !Array.isArray(event)) this.read(event as Record<string, unknown>, stream);
      },
    });
    return stream.finish(finished, this.info, this.needsResult);
  }
}
