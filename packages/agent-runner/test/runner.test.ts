import { afterAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProject, listCheckpoints, loadManifest, saveCheckpoint } from "@studio/core";
import { type Checks, ClaudeRunner, runRequest } from "../src/index.ts";

const base = mkdtempSync(join(tmpdir(), "studio-agent-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");
const resources = { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") };
let count = 0;
let root = "";
let fake = "";
let runner: ClaudeRunner;
const calls = () =>
  JSON.parse(readFileSync(join(fake, "calls.json"), "utf8")) as { args: string[]; prompt: string; env: string[]; cwd: string }[];
const script = (...steps: Record<string, string>[]) => writeFileSync(join(fake, "script.json"), JSON.stringify(steps));

/** Passes when main.ts says so, like a real playtest of a real build. */
const checks: Checks = {
  build: async (at) =>
    readFileSync(join(at, "src/main.ts"), "utf8").includes("syntax error")
      ? { ok: false, error: "main.ts(1,1): syntax error" }
      : { ok: true },
  playtest: async (at) =>
    readFileSync(join(at, "src/main.ts"), "utf8").includes("good") ? { ok: true, problems: [] } : { ok: false, problems: ["Error: boom"] },
};

beforeEach(async () => {
  fake = join(base, `fake-${count}`);
  mkdirSync(fake);
  root = (await createProject(join(base, String(count++)), resources, { description: "a fox game" })).root;
  writeFileSync(join(root, "src/main.ts"), "// good, first");
  await saveCheckpoint(root, "Starting point");
  process.env.CLAUDE_CONFIG_DIR = fake;
  process.env.STUDIO_TEST_HOST_PASSWORD = "secret";
  delete process.env.ANTHROPIC_API_KEY;
  runner = new ClaudeRunner({ command: [process.execPath, join(import.meta.dir, "fake-claude.ts")], tools: fake });
});

const request = (extra: Partial<Parameters<typeof runRequest>[0]> = {}) =>
  runRequest({
    root,
    request: "Jump higher",
    label: "Jump higher",
    runner,
    checks,
    signal: new AbortController().signal,
    onEvent: () => {},
    ...extra,
  });
const main = () => readFileSync(join(root, "src/main.ts"), "utf8");

test("a passing change becomes a checkpoint, and the agent sees no studio secrets", async () => {
  script({
    "src/main.ts": "// good, higher",
    "assets/plan.json": JSON.stringify([{ id: "fox", type: "sprite", purpose: "player", description: "a fox" }]),
  });
  const events: string[] = [];
  const result = await request({ onEvent: (event) => events.push(event.text) });
  expect(result).toMatchObject({ outcome: "ready", summary: "The fox jumps higher.", session: "session-1" });
  expect((await listCheckpoints(root))[0]).toMatchObject({ label: "Jump higher", passed: true });
  expect(loadManifest(root).assets[0]).toMatchObject({ id: "fox", current: 0 });
  expect(events).toEqual(["Building", "Writing main.ts", "Done.", "Testing"]);
  const [call] = calls();
  expect(call!.prompt).toBe("Jump higher");
  expect(call!.cwd).toEndWith(root);
  expect(call!.env).not.toContain("STUDIO_TEST_HOST_PASSWORD");
  expect(call!.args.join(" ")).toContain("--setting-sources project --strict-mcp-config --permission-mode acceptEdits");
});

test("problems go back to the agent until the game passes", async () => {
  script({ "src/main.ts": "syntax error" }, { "src/main.ts": "bad" }, { "src/main.ts": "// good, fixed" });
  expect((await request()).outcome).toBe("ready");
  const prompts = calls().map((call) => call.prompt);
  expect(prompts[1]).toContain("syntax error");
  expect(prompts[2]).toContain("Error: boom");
  expect(calls()[1]!.args).toContain("session-1");
});

test("a game that can't be fixed ends on the last passing checkpoint, with the error", async () => {
  script({ "src/main.ts": "bad", "src/extra.ts": "x" });
  const result = await request({ limits: { repairs: 2, minutes: 5 } });
  expect(result).toMatchObject({ outcome: "failed", problems: ["Error: boom"] });
  expect(calls()).toHaveLength(3);
  expect(main()).toBe("// good, first");
  expect(existsSync(join(root, "src/extra.ts"))).toBe(false);
});

test("stop ends the agent and its helpers, and undoes the attempt", async () => {
  script({ "src/main.ts": "half done" });
  writeFileSync(join(fake, "hang"), "");
  const stop = new AbortController();
  const running = request({ signal: stop.signal });
  for (let i = 0; i < 100 && !existsSync(join(fake, "helper.pid")); i++) await Bun.sleep(50);
  expect(main()).toBe("half done");
  stop.abort();
  expect((await running).outcome).toBe("stopped");
  expect(main()).toBe("// good, first");
  await Bun.sleep(200);
  expect(() => process.kill(Number(readFileSync(join(fake, "helper.pid"), "utf8")), 0)).toThrow();
});

test("the time limit ends the request the same way", async () => {
  script({ "src/main.ts": "half done" });
  writeFileSync(join(fake, "hang"), "");
  expect((await request({ limits: { repairs: 1, minutes: 0.02 } })).outcome).toBe("timeout");
  expect(main()).toBe("// good, first");
});

test("edits made by hand are kept as their own checkpoint", async () => {
  writeFileSync(join(root, "notes.txt"), "mine");
  script({ "src/main.ts": "// good, next" });
  await request();
  expect((await listCheckpoints(root)).map((one) => [one.label, one.passed])).toEqual([
    ["Jump higher", true],
    ["Changes made outside the studio", false],
    ["Starting point", true],
  ]);
});

test("a bad asset list is sent back to the agent", async () => {
  script({ "src/main.ts": "// good", "assets/plan.json": '[{"id":"Bad Id"}]' }, { "assets/plan.json": "[]" });
  expect((await request()).outcome).toBe("ready");
  expect(calls()[1]!.prompt).toContain("needs a valid id");
});

test("a conversation that no longer exists starts again", async () => {
  script({}, { "src/main.ts": "// good, again" });
  expect((await request({ session: "gone-session" })).outcome).toBe("ready");
  expect(calls()[1]!.args).not.toContain("gone-session");
});

test("a missing or signed-out agent is explained before anything happens", async () => {
  writeFileSync(join(fake, "signed-out"), "");
  expect(request()).rejects.toThrow("not signed in");
  const missing = new ClaudeRunner({ command: [join(fake, "not-there")], tools: fake });
  expect(await missing.detect()).toMatchObject({ ready: false, reason: expect.stringContaining("claude.com/claude-code") });
  const broken = join(fake, "broken");
  writeFileSync(broken, "#!/bin/sh\nexit 3\n");
  chmodSync(broken, 0o755);
  expect((await new ClaudeRunner({ command: [broken], tools: fake }).detect()).ready).toBe(false);
  expect(existsSync(join(fake, "calls.json"))).toBe(false);
});
