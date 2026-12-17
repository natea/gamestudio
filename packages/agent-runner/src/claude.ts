import { cleanEnv, runProgram } from "./process.ts";
import type { AgentEvent, AgentResult, AgentRun, AgentRunner, AgentStatus } from "./runner.ts";

const INSTALL =
  "Claude Code builds the games, and it isn't installed. Get it from https://claude.com/claude-code, run claude once to sign in, then try again.";
const SIGN_IN = "Claude Code is installed but not signed in. Run claude in a terminal, sign in, then try again.";
/** The agent's own sign-in, which it needs. Everything else in the environment is left out. */
const OWN = /^(ANTHROPIC_\w+|CLAUDE_CONFIG_DIR|CLAUDE_CODE_OAUTH_TOKEN)$/;

export interface ClaudeOptions {
  command?: string[];
  /** A folder with the `bun` and `playtest` commands the agent may run. */
  tools: string;
}

export class ClaudeRunner implements AgentRunner {
  private command: string[];
  private env: Record<string, string>;

  constructor(options: ClaudeOptions) {
    this.command = options.command ?? ["claude"];
    this.env = cleanEnv({ PATH: `${options.tools}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}` }, OWN);
  }

  async detect(): Promise<AgentStatus> {
    const name = "Claude Code";
    const ask = (...args: string[]) =>
      runProgram([...this.command, ...args], { cwd: process.cwd(), env: this.env, signal: AbortSignal.timeout(20000) });
    let version: string;
    try {
      const run = await ask("--version");
      if (run.code !== 0) return { ready: false, name, reason: INSTALL };
      version = run.out.trim().split(" ")[0]!;
    } catch {
      return { ready: false, name, reason: INSTALL };
    }
    if (this.env.ANTHROPIC_API_KEY) return { ready: true, name, version, reason: "" };
    try {
      const status = JSON.parse((await ask("auth", "status")).out) as { loggedIn?: boolean };
      return { ready: status.loggedIn === true, name, version, reason: status.loggedIn ? "" : SIGN_IN };
    } catch {
      return { ready: false, name, version, reason: SIGN_IN };
    }
  }

  async run(options: AgentRun): Promise<AgentResult> {
    const result: AgentResult = { ok: false, summary: "" };
    const args = [
      "-p",
      ...["--output-format", "stream-json", "--verbose"],
      // Project settings only, and no MCP servers: a game must not depend on this user's setup.
      ...["--setting-sources", "project", "--strict-mcp-config"],
      // Edits inside the project are fine. Any other command is refused, because nobody is there to answer.
      ...["--permission-mode", "acceptEdits"],
      ...["--tools", "Read,Edit,Write,Glob,Grep,Bash,Skill"],
      ...["--allowedTools", "Bash(bun run build),Bash(playtest),Bash(ls:*),Skill"],
      ...[
        "--disallowedTools",
        "Edit(./studio.json),Edit(./assets/manifest.json),Edit(./assets/versions/**),Edit(./public/assets/**),Edit(./.studio/**),Edit(./.claude/**),Bash(git:*)",
      ],
      ...(options.session ? ["--resume", options.session] : []),
    ];
    const finished = await runProgram([...this.command, ...args], {
      cwd: options.root,
      env: this.env,
      signal: options.signal,
      input: options.prompt,
      onLine: (line) => this.read(line, result, options.onEvent),
    });
    if (!result.ok && !result.error) result.error = finished.err.trim().slice(-600) || `Claude Code ended early (${finished.code}).`;
    return result;
  }

  private read(line: string, result: AgentResult, tell: (event: AgentEvent) => void) {
    let event: {
      type?: string;
      subtype?: string;
      session_id?: string;
      is_error?: boolean;
      result?: string;
      parent_tool_use_id?: string | null;
      message?: { content?: { type: string; text?: string; name?: string; input?: Record<string, unknown> }[] };
    };
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.session_id) result.session = event.session_id;
    if (event.type === "assistant" && !event.parent_tool_use_id)
      for (const part of event.message?.content ?? []) {
        if (part.type === "text" && part.text?.trim()) tell({ kind: "text", text: part.text.trim() });
        if (part.type === "tool_use") tell({ kind: "action", text: describe(part.name ?? "", part.input ?? {}) });
      }
    if (event.type === "result") {
      result.ok = !event.is_error;
      if (event.is_error) result.error = event.result || `Claude Code stopped: ${event.subtype}.`;
      else result.summary = event.result ?? "";
    }
  }
}

/** Plain words for what the agent is doing. */
function describe(tool: string, input: Record<string, unknown>): string {
  const file = String(input.file_path ?? "")
    .split(/[\\/]/)
    .at(-1);
  if (tool === "Read" && /\.png$/.test(file ?? "")) return "Looking at a screenshot of the game";
  if (tool === "Read") return `Reading ${file}`;
  if (tool === "Write" || tool === "Edit") return `Writing ${file}`;
  if (tool === "Glob" || tool === "Grep") return "Searching the project";
  if (tool === "Skill") return `Using the ${input.skill} guide`;
  if (tool === "Bash" && /playtest/.test(String(input.command))) return "Playing the game to test it";
  if (tool === "Bash" && /build/.test(String(input.command))) return "Building the game";
  return "Working";
}
