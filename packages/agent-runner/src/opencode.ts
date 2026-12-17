import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CliRunner, PROTECTED, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import type { AgentRun } from "./runner.ts";

/** OpenCode's own permission rules: edits anywhere but the studio's files, and only the build, playtest and ls commands. */
export function openCodePermissions() {
  return {
    $schema: "https://opencode.ai/config.json",
    permission: {
      edit: { "*": "allow", ...Object.fromEntries(PROTECTED.map((path) => [path, "deny"])) },
      bash: { "*": "deny", "bun run build": "allow", playtest: "allow", "playtest *": "allow", ls: "allow", "ls *": "allow" },
      webfetch: "deny",
      websearch: "deny",
      external_directory: "deny",
    },
  };
}

export class OpenCodeRunner extends CliRunner {
  private config: string;

  constructor(options: RunnerOptions) {
    super("opencode", options);
    this.needsResult = false;
    this.config = join(options.tools, "opencode.json");
  }

  protected async signedIn() {
    const run = await this.ask("auth", "list");
    return run.code === 0 && /\bstored\b/i.test(`${run.out}\n${run.err}`);
  }

  protected start(options: AgentRun) {
    mkdirSync(this.tools, { recursive: true });
    writeFileSync(this.config, `${JSON.stringify(openCodePermissions(), null, 2)}\n`);
    // --auto approves what the rules don't deny, because nobody is there to answer.
    const args = ["run", "--format", "json", "--auto", ...(options.session ? ["--session", options.session] : [])];
    // A message starting with a dash would be read as a flag.
    args.push(options.prompt.startsWith("-") ? ` ${options.prompt}` : options.prompt);
    return { args, env: { OPENCODE_CONFIG: this.config } };
  }

  protected read(event: Record<string, unknown>, stream: Stream) {
    stream.session(event.sessionID);
    const part = (event.part ?? {}) as { tool?: string; text?: string; state?: { input?: Record<string, unknown> } };
    if (event.type === "tool_use") stream.action(toolFrom(part.tool ?? "", part.state?.input));
    if (event.type === "text") stream.text(part.text);
    if (event.type === "error") {
      const error = (event.error ?? {}) as { message?: string; data?: { message?: string } };
      stream.fail(error.data?.message ?? error.message);
    }
  }
}
