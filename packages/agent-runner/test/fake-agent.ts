/**
 * Stands in for any supported agent program, replaying a recorded event stream from ./streams.
 * The first argument names the agent. Its folder comes in the agent's own variable, the only kind that reaches it.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [agent = "", ...args] = process.argv.slice(2);
const DIRS: Record<string, string> = {
  claude: "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
  opencode: "OPENCODE_FAKE_DIR",
  gemini: "GEMINI_FAKE_DIR",
  grok: "GROK_BUILD_FAKE_DIR",
};
const here = process.env[DIRS[agent]!]!;
const out = (text: string) => console.log(text);

if (args[0] === "--version") out(`${agent} 9.9.9`);
else if (agent === "claude" && args[0] === "auth") out(JSON.stringify({ loggedIn: !existsSync(join(here, "signed-out")) }));
else if (agent === "codex" && args[0] === "login") out(existsSync(join(here, "signed-out")) ? "Not logged in" : "Logged in using ChatGPT");
else if (agent === "grok" && args.includes("status")) out(existsSync(join(here, "signed-out")) ? "Not logged in" : "✓ Logged in as tester");
else if (agent === "opencode" && args[0] === "auth") out(existsSync(join(here, "signed-out")) ? "" : "OpenAI    OAuth    stored");
else if (agent === "opencode" && args[0] === "models") out("anthropic/claude-opus-5-6\nopenai/gpt-6.3-astra\nupdating the list");
else if (agent === "codex" && args[0] === "debug")
  out(
    JSON.stringify({
      models: [
        { slug: "gpt-6.3-astra", display_name: "GPT-6.3-Astra", description: "Most capable.", visibility: "list" },
        { slug: "codex-auto-review", display_name: "Codex Auto Review", visibility: "hide" },
      ],
    }),
  );
else if (agent === "claude" && args.includes("--input-format")) {
  const asked = JSON.parse(await Bun.stdin.text());
  const models = [
    { value: "default", displayName: "Default (recommended)", resolvedModel: "claude-opus-5-6" },
    { value: "opus", displayName: "Opus 5.6", resolvedModel: "claude-opus-5-6", description: "For complex work" },
    { value: "sonnet", displayName: "Sonnet 5.6", resolvedModel: "claude-sonnet-5-6", description: "Most efficient" },
  ];
  out(JSON.stringify({ type: "system", subtype: "hook_started" }));
  if (asked.request.subtype === "initialize" && !existsSync(join(here, "changed")))
    out(JSON.stringify({ type: "control_response", response: { subtype: "success", response: { models } } }));
} else {
  const stdin = await Bun.stdin.text();
  const calls = existsSync(join(here, "calls.json")) ? JSON.parse(readFileSync(join(here, "calls.json"), "utf8")) : [];
  calls.push({
    args,
    prompt: stdin,
    env: Object.keys(process.env),
    knowsItch: Object.values(process.env).join().includes("itch-browser"),
    shell: process.env.SHELL,
    cwd: process.cwd(),
  });
  writeFileSync(join(here, "calls.json"), JSON.stringify(calls));
  const scenario = existsSync(join(here, "scenario")) ? readFileSync(join(here, "scenario"), "utf8").trim() : "normal";
  // What the recorded run did to the files.
  if (scenario === "normal") writeFileSync(join(process.cwd(), "src/main.ts"), `// good, by ${agent}\n`);
  if (scenario === "protected") writeFileSync(join(process.cwd(), "assets/manifest.json"), "{}\n");
  const stream = readFileSync(join(import.meta.dir, "streams", agent, `${scenario}.jsonl`), "utf8");
  for (const line of stream.split("\n").filter(Boolean)) out(line.replaceAll("/game", process.cwd()));
  const err = join(import.meta.dir, "streams", agent, `${scenario}.err`);
  if (existsSync(err)) console.error(readFileSync(err, "utf8"));
  if (scenario === "error") process.exit(1);
}
