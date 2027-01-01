import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CliRunner, PROTECTED, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import { runProgram } from "./process.ts";
import type { AgentModel, AgentRun } from "./runner.ts";

/** Project settings only, and no MCP servers: a game must not depend on this user's setup. */
const OWN_SETUP = ["--setting-sources", "project", "--strict-mcp-config"];

export class ClaudeRunner extends CliRunner {
  constructor(options: RunnerOptions) {
    super("claude", options);
  }

  protected async signedIn() {
    if (this.env.ANTHROPIC_API_KEY) return true;
    const status = JSON.parse((await this.ask("auth", "status")).out) as { loggedIn?: boolean };
    return status.loggedIn === true;
  }

  /** The greeting Claude Code's own SDK opens with. It answers with the account's models, and ends without a prompt. */
  protected async listModels(): Promise<AgentModel[]> {
    mkdirSync(this.tools, { recursive: true });
    const args = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence"];
    const { out } = await runProgram([...this.command, ...args, ...OWN_SETUP], {
      cwd: this.tools,
      env: this.env,
      signal: AbortSignal.timeout(20000),
      input: `${JSON.stringify({ type: "control_request", request_id: "models", request: { subtype: "initialize" } })}\n`,
    });
    const answer = out.split("\n").find((line) => line.includes('"control_response"'));
    type Listed = { value: string; displayName: string; description?: string; resolvedModel?: string };
    const listed: Listed[] = JSON.parse(answer ?? "{}").response?.response?.models ?? [];
    const usual = listed.find((one) => one.value === "default")?.resolvedModel;
    const models = listed.filter((one) => one.value !== "default");
    const first = models.find((one) => usual && one.resolvedModel === usual);
    return models.map((one) => ({ name: one.value, label: one.displayName, about: one.description, isDefault: one === first }));
  }

  protected start(options: AgentRun) {
    const args = [
      "-p",
      ...["--output-format", "stream-json", "--verbose"],
      ...OWN_SETUP,
      // Edits inside the project are fine. Any other command is refused, because nobody is there to answer.
      ...["--permission-mode", "acceptEdits"],
      ...["--tools", "Read,Edit,Write,Glob,Grep,Bash,Skill"],
      ...["--allowedTools", "Bash(bun run build),Bash(playtest),Bash(ls:*),Skill"],
      ...["--disallowedTools", [...PROTECTED.map((path) => `Edit(./${path})`), "Bash(git:*)"].join(",")],
      ...this.modelArgs(),
      ...(options.session ? ["--resume", options.session] : []),
    ];
    // Claude Code reads this file before every command.
    return {
      args,
      input: options.prompt,
      env: process.platform === "win32" ? undefined : { CLAUDE_ENV_FILE: join(this.tools, "path.sh") },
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
