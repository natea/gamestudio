import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CliRunner, PROTECTED, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import { contextFor, findModel, LEAST_CONTEXT } from "./models.ts";
import type { AgentModel, AgentRun, AgentStatus } from "./runner.ts";

/** OpenCode's own permission rules: edits anywhere but the studio's files, and only the build, playtest and ls commands. */
export function openCodePermissions(reads?: string) {
  return {
    $schema: "https://opencode.ai/config.json",
    permission: {
      edit: {
        "*": "allow",
        ...Object.fromEntries([...PROTECTED, ...(reads ? [`${reads}/**`] : [])].map((path) => [path, "deny"])),
      },
      bash: { "*": "deny", "bun run build": "allow", playtest: "allow", "playtest *": "allow", ls: "allow", "ls *": "allow" },
      webfetch: "deny",
      websearch: "deny",
      external_directory: reads ? { "*": "deny", [`${reads}/**`]: "allow" } : "deny",
      // Code Mode: worktrees, automations, and pictures and videos from paid services.
      execute: "deny",
    },
  };
}

/** The variable that carries the model server's key, so the key is never written to a file. */
const KEY = "STUDIO_MODEL_KEY";

export class OpenCodeRunner extends CliRunner {
  private config: string;
  /** How much the model can read at once, found by the last check. */
  private context?: number;

  constructor(options: RunnerOptions) {
    super("opencode", options);
    this.needsResult = false;
    this.config = join(options.tools, "opencode.json");
  }

  /** With the user's own model server there is nothing to sign in to, but the server must have the model. */
  async detect(): Promise<AgentStatus> {
    const status = await super.detect();
    if (!status.ready || !this.model?.server) return status;
    const { model, server } = this.model;
    try {
      this.context = contextFor(server, await findModel(server, model));
    } catch (error) {
      return { ...status, ready: false, reason: error instanceof Error ? error.message : String(error) };
    }
    const context = this.context.toLocaleString("en-US");
    return { ...status, note: `Uses ${model} on ${new URL(server.address).host}, with a context of ${context} tokens.` };
  }

  /** The user's own model server as an OpenCode provider named `studio`. */
  private provider() {
    if (!this.model?.server) return {};
    const { model, server } = this.model;
    const context = this.context ?? server.context ?? LEAST_CONTEXT;
    const chosen = {
      modelID: model,
      name: model,
      capabilities: { tools: true, input: server.sees ? ["text", "image"] : ["text"], output: ["text"] },
      limit: { context, output: Math.min(32000, Math.floor(context / 4)) },
    };
    const settings = { baseURL: server.address, ...(server.key ? { apiKey: `{env:${KEY}}` } : {}) };
    const studio = { name: "Own model server", package: "@opencode/ai/providers/openai-compatible", settings, models: { chosen } };
    return { model: "studio/chosen", providers: { studio } };
  }

  protected modelArgs() {
    return this.model?.server ? ["--model", "studio/chosen"] : super.modelArgs();
  }

  protected async signedIn() {
    if (this.model?.server) return true;
    const run = await this.ask("auth", "list");
    return run.code === 0 && /\bstored\b/i.test(`${run.out}\n${run.err}`);
  }

  protected async listModels(): Promise<AgentModel[]> {
    const { out } = await this.ask("models");
    return out
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[^\s/]+\/\S+$/.test(line))
      .map((name) => ({ name, label: name }));
  }

  protected start(options: AgentRun) {
    mkdirSync(this.tools, { recursive: true });
    writeFileSync(this.config, `${JSON.stringify({ ...openCodePermissions(options.reads), ...this.provider() }, null, 2)}\n`);
    // OpenCode's background service doesn't read OPENCODE_CONFIG, so without --standalone neither the rules nor the model would count.
    // --auto approves what the rules don't deny, because nobody is there to answer.
    const args = [
      "run",
      "--standalone",
      "--format",
      "json",
      "--auto",
      ...this.modelArgs(),
      ...(options.session ? ["--session", options.session] : []),
    ];
    // A message starting with a dash would be read as a flag.
    args.push(options.prompt.startsWith("-") ? ` ${options.prompt}` : options.prompt);
    const env: Record<string, string> = { OPENCODE_CONFIG: this.config };
    // zsh reads its startup files for every command, and some reset PATH, which loses the studio's `playtest`.
    if (process.platform !== "win32") env.SHELL = "/bin/sh";
    const server = this.model?.server;
    if (server) {
      // The user's own plugins, tools and skills can fill a local model's whole context before the game is even mentioned.
      env.XDG_CONFIG_HOME = join(this.tools, "opencode-home");
      env.OPENCODE_DISABLE_CLAUDE_CODE = "1";
      mkdirSync(env.XDG_CONFIG_HOME, { recursive: true });
      if (server.key) env[KEY] = server.key;
    }
    return { args, env };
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
