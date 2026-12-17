/** Stands in for the claude program. What it does is set by files in FAKE_DIR, next to this test's project. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = process.env.CLAUDE_CONFIG_DIR!;
const args = process.argv.slice(2);
const say = (event: object) => console.log(JSON.stringify({ session_id: "session-1", ...event }));
if (args[0] === "--version") console.log("9.9.9 (Claude Code)");
else if (args[0] === "auth") console.log(JSON.stringify({ loggedIn: !existsSync(join(here, "signed-out")) }));
else {
  const prompt = await Bun.stdin.text();
  const calls = existsSync(join(here, "calls.json")) ? JSON.parse(readFileSync(join(here, "calls.json"), "utf8")) : [];
  calls.push({ args, prompt, env: Object.keys(process.env), cwd: process.cwd() });
  writeFileSync(join(here, "calls.json"), JSON.stringify(calls));
  say({ type: "system", subtype: "init" });
  say({ type: "assistant", message: { content: [{ type: "tool_use", name: "Write", input: { file_path: "/x/src/main.ts" } }] } });
  if (args.includes("gone-session")) {
    console.error("No conversation found");
    process.exit(1);
  }
  const script = JSON.parse(readFileSync(join(here, "script.json"), "utf8")) as Record<string, string>[];
  for (const [file, text] of Object.entries(script[Math.min(calls.length, script.length) - 1]!))
    writeFileSync(join(process.cwd(), file), text);
  if (existsSync(join(here, "hang"))) {
    // A helper process must end too.
    const helper = Bun.spawn(["sleep", "300"]);
    writeFileSync(join(here, "helper.pid"), String(helper.pid));
    await Bun.sleep(300000);
  }
  say({ type: "assistant", message: { content: [{ type: "text", text: "Done." }] } });
  say({ type: "result", subtype: "success", is_error: false, result: "The fox jumps higher." });
}
