import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CliRunner, type RunnerOptions, type Stream, toolFrom } from "./cli.ts";
import type { AgentRun } from "./runner.ts";

/** Gemini CLI policy: the build, playtest and ls may run; the studio's files and the web are refused. */
export const GEMINI_POLICY = `# Written by Game Studio for each run. Edits are allowed by --approval-mode auto_edit.
[[rule]]
toolName = "run_shell_command"
commandPrefix = ["bun run build", "playtest", "ls"]
decision = "allow"
priority = 500

${["write_file", "replace"]
  .map(
    (tool) => `[[rule]]
toolName = "${tool}"
argsPattern = '"file_path":"[^"]*(studio\\.json|assets/manifest\\.json|assets/versions/|public/assets/|\\.studio/|\\.claude/|\\.agents/|\\.cursor/|\\.git/|CLAUDE\\.md|AGENTS\\.md|GEMINI\\.md)'
decision = "deny"
priority = 600
`,
  )
  .join("\n")}
${["web_fetch", "google_web_search"]
  .map(
    (tool) => `[[rule]]
toolName = "${tool}"
decision = "deny"
priority = 600
`,
  )
  .join("\n")}`;

export class GeminiRunner extends CliRunner {
  private policy: string;

  constructor(options: RunnerOptions) {
    super("gemini", options);
    this.policy = join(options.tools, "gemini-policy.toml");
  }

  /** Gemini CLI has no status command: a key, or the credentials its Google sign-in saves. */
  protected async signedIn() {
    if (this.env.GEMINI_API_KEY || this.env.GOOGLE_API_KEY || this.env.GOOGLE_APPLICATION_CREDENTIALS) return true;
    const home = this.env.HOME ?? this.env.USERPROFILE ?? "";
    if (!home) return false;
    // Google sign-in, or a key Gemini CLI saved itself (file form).
    if (["oauth_creds.json", "gemini-credentials.json"].some((file) => existsSync(join(home, ".gemini", file)))) return true;
    // A key in the .env files Gemini CLI reads when nothing nearer has one.
    const KEY = /^\s*(export\s+)?(GEMINI_API_KEY|GOOGLE_API_KEY)\s*=\s*\S/m;
    for (const file of [join(home, ".gemini", ".env"), join(home, ".env")])
      if (existsSync(file) && KEY.test(readFileSync(file, "utf8"))) return true;
    // Google sign-in or a key, kept in the macOS keychain.
    if (process.platform === "darwin")
      for (const service of ["gemini-cli-oauth", "gemini-cli-api-key"])
        if (Bun.spawnSync(["security", "find-generic-password", "-s", service], { stdout: "ignore", stderr: "ignore" }).exitCode === 0)
          return true;
    return false;
  }

  protected start(options: AgentRun) {
    mkdirSync(this.tools, { recursive: true });
    writeFileSync(this.policy, GEMINI_POLICY);
    // The prompt arrives on stdin. Commands outside the policy need an answer, so headless they are refused.
    const args = [
      ...["-p", ""],
      ...["--output-format", "stream-json"],
      ...["--approval-mode", "auto_edit"],
      ...["--policy", this.policy],
      // The game's own folder holds its instructions and skills.
      "--skip-trust",
      ...this.modelArgs(),
      ...(options.reads ? ["--include-directories", options.reads] : []),
      ...(options.session ? ["--resume", options.session] : []),
    ];
    return { args, input: options.prompt };
  }

  protected read(event: Record<string, unknown>, stream: Stream) {
    if (event.type === "init") stream.session(event.session_id);
    if (event.type === "message" && event.role === "assistant") {
      if (event.delta) stream.delta(event.content);
      else stream.text(event.content);
    }
    if (event.type === "tool_use") stream.action(toolFrom(String(event.tool_name ?? ""), event.parameters as Record<string, unknown>));
    if (event.type === "error" && event.severity === "error") stream.warn(event.message);
    if (event.type === "result") {
      if (event.status === "success") stream.succeed();
      else stream.fail((event.error as { message?: string } | undefined)?.message);
    }
  }
}
