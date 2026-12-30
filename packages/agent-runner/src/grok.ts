import { CliRunner, type RunnerOptions, type Stream, type Tool, toolFrom } from "./cli.ts";
import type { AgentRun } from "./runner.ts";

/**
 * Grok Build's agent (`grok-build agent`, Cursor's agent CLI). Its limits come from the game's `.cursor/cli.json`, which the
 * studio writes with the rest of the guidance: the build, playtest and ls may run, and the studio's files may not be written.
 * Print mode refuses any other command without asking.
 */
export class GrokRunner extends CliRunner {
  constructor(options: RunnerOptions) {
    super("grok", options);
  }

  protected async signedIn() {
    if (this.env.GROK_BUILD_API_KEY || this.env.CURSOR_API_KEY) return true;
    const run = await this.ask("status");
    const said = `${run.out}\n${run.err}`;
    return run.code === 0 && /logged in/i.test(said) && !/not logged in/i.test(said);
  }

  protected start(options: AgentRun) {
    const args = [
      "-p",
      ...["--output-format", "stream-json"],
      // The game's folder holds its own instructions and limits.
      "--trust",
      ...this.modelArgs(),
      ...(options.session ? ["--resume", options.session] : []),
      // After --, a prompt that starts with a dash is still the prompt.
      "--",
      options.prompt,
    ];
    return { args };
  }

  protected read(event: Record<string, unknown>, stream: Stream) {
    stream.session(event.session_id);
    if (event.type === "assistant") {
      const content = (event.message as { content?: { type?: string; text?: string }[] } | undefined)?.content ?? [];
      for (const part of content) if (part.type === "text") stream.text(part.text);
    }
    if (event.type === "tool_call" && event.subtype === "started") stream.action(cursorTool(event.tool_call as Record<string, unknown>));
    if (event.type === "result") {
      // Its result joins every message of the run, so the last one is the summary.
      if (event.is_error) stream.fail(event.result);
      else stream.succeed();
    }
  }
}

/** Cursor names each call by its kind: `readToolCall`, `editToolCall`, `shellToolCall` and so on. */
function cursorTool(call: Record<string, unknown> = {}): Tool {
  const key = Object.keys(call).find((name) => name.endsWith("ToolCall"));
  if (!key) return { kind: "other" };
  const args = ((call[key] as { args?: Record<string, unknown> })?.args ?? {}) as Record<string, unknown>;
  const kind = key.replace(/ToolCall$/, "").toLowerCase();
  if (kind === "shell") return { kind: "command", command: String(args.command ?? "") };
  if (/^(edit|write|delete|strreplace|multiedit)$/.test(kind)) return { kind: "write", file: String(args.path ?? "") };
  return toolFrom(kind, args);
}
