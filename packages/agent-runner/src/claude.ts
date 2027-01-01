import { join } from "node:path";
import { CliRunner, PROTECTED, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import type { AgentRun } from "./runner.ts";

export class ClaudeRunner extends CliRunner {
  constructor(options: RunnerOptions) {
    super("claude", options);
  }

  protected async signedIn() {
    if (this.env.ANTHROPIC_API_KEY) return true;
    const status = JSON.parse((await this.ask("auth", "status")).out) as { loggedIn?: boolean };
    return status.loggedIn === true;
  }

  protected start(options: AgentRun) {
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
        // Two slashes mean a path from the top of the disk.
        [...PROTECTED.map((path) => `Edit(./${path})`), ...(options.reads ? [`Edit(/${options.reads}/**)`] : []), "Bash(git:*)"].join(","),
      ],
      ...(options.reads ? ["--add-dir", options.reads] : []),
      ...this.modelArgs(),
      ...(options.session ? ["--resume", options.session] : []),
    ];
    // Claude Code reads this file before every command.
    return {
      args,
      input: options.prompt,
      env:
        process.platform === "win32"
          ? undefined
          : {
              CLAUDE_ENV_FILE: join(this.tools, "path.sh"),
              // Testing a mod takes longer than Claude Code waits for a command by itself.
              ...(options.reads ? { BASH_DEFAULT_TIMEOUT_MS: "900000", BASH_MAX_TIMEOUT_MS: "1800000" } : {}),
            },
    };
  }

  protected read(event: Record<string, unknown>, stream: Stream) {
    stream.session(event.session_id);
    const message = event.message as { content?: { type: string; text?: string; name?: string; input?: Record<string, unknown> }[] };
    if (event.type === "assistant" && !event.parent_tool_use_id)
      for (const part of message?.content ?? []) {
        if (part.type === "text") stream.text(part.text);
        if (part.type === "tool_use") stream.action(toolFrom(part.name ?? "", part.input));
      }
    if (event.type === "result") {
      if (event.is_error) stream.fail(event.result || `Claude Code stopped: ${event.subtype}.`);
      else stream.succeed(event.result ?? "");
    }
  }
}
