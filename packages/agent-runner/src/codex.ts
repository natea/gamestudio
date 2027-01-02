import { CliRunner, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import type { AgentModel, AgentRun } from "./runner.ts";

/**
 * Codex can't refuse single paths or commands, so its limit is the sandbox: it may write inside the game's folder only, with no
 * network, and never into `.git`. The studio checks its own files after each run.
 */
export class CodexRunner extends CliRunner {
  constructor(options: RunnerOptions) {
    super("codex", options);
  }

  protected async signedIn() {
    if (this.env.OPENAI_API_KEY) return true;
    const run = await this.ask("login", "status");
    return run.code === 0 && /logged in/i.test(`${run.out}\n${run.err}`) && !/not logged in/i.test(`${run.out}\n${run.err}`);
  }

  protected async listModels(): Promise<AgentModel[]> {
    type Listed = { slug: string; display_name: string; description?: string; visibility?: string };
    const { models } = JSON.parse((await this.ask("debug", "models")).out) as { models: Listed[] };
    return models
      .filter((one) => one.visibility === "list")
      .map((one) => ({ name: one.slug, label: one.display_name, about: one.description }));
  }

  protected start(options: AgentRun) {
    // The user's own config and rules are left out: a game must not depend on this user's setup. The sign-in still works.
    const own = ["--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", ...this.modelArgs()];
    const args = options.session
      ? ["exec", "resume", ...own, "-c", 'sandbox_mode="workspace-write"', options.session, "-"]
      : ["exec", ...own, "--sandbox", "workspace-write", "-"];
    return { args, input: options.prompt };
  }

  protected read(event: Record<string, unknown>, stream: Stream) {
    const item = (event.item ?? {}) as { type?: string; text?: string; command?: string; status?: string; changes?: { path?: string }[] };
    if (event.type === "thread.started") stream.session(event.thread_id);
    if (event.type === "item.started" && item.type === "command_execution") stream.action({ kind: "command", command: item.command ?? "" });
    if (event.type === "item.completed") {
      if (item.type === "agent_message") stream.text(item.text);
      if (item.type === "file_change" && item.status === "completed")
        for (const change of item.changes ?? []) stream.action(toolFrom("write", { path: change.path }));
    }
    if (event.type === "error") stream.warn(event.message);
    if (event.type === "turn.failed") stream.fail((event.error as { message?: string } | undefined)?.message);
    if (event.type === "turn.completed") stream.succeed();
  }
}
