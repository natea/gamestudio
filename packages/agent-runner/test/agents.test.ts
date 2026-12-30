import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProject, listCheckpoints, saveCheckpoint } from "@studio/core";
import {
  AGENTS,
  type AgentEvent,
  type AgentId,
  type Checks,
  makeRunner,
  notReady,
  runRequest,
  toolFrom,
  describe as words,
} from "../src/index.ts";

const base = mkdtempSync(join(tmpdir(), "studio-agents-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");
const resources = { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") };
const DIRS: Record<AgentId, string> = {
  claude: "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
  opencode: "OPENCODE_FAKE_DIR",
  gemini: "GEMINI_FAKE_DIR",
  grok: "GROK_BUILD_FAKE_DIR",
};
/** A sign-in variable for each agent, to see that none reaches another agent. */
const KEYS: Record<AgentId, string> = {
  claude: "ANTHROPIC_API_KEY",
  codex: "OPENAI_API_KEY",
  opencode: "OPENCODE_API_KEY",
  gemini: "GEMINI_API_KEY",
  grok: "GROK_BUILD_API_KEY",
};

const checks: Checks = {
  build: async () => ({ ok: true }),
  playtest: async (at) =>
    readFileSync(join(at, "src/main.ts"), "utf8").includes("good") ? { ok: true, problems: [] } : { ok: false, problems: ["Error: boom"] },
};

let count = 0;
let root = "";
let fake = "";
beforeEach(async () => {
  fake = join(base, `fake-${count}`);
  mkdirSync(fake);
  root = (await createProject(join(base, String(count++)), resources, { description: "a fox game" })).root;
  writeFileSync(join(root, "src/main.ts"), "// good, first");
  await saveCheckpoint(root, "Starting point");
  process.env.STUDIO_TEST_HOST_PASSWORD = "secret";
  process.env.STUDIO_TEST_ITCH = "/home/me/.gamestudio/itch-browser";
  for (const [id, key] of Object.entries(KEYS)) process.env[key] = `key-for-${id}`;
});

const fakeFor = (id: AgentId) => {
  process.env[DIRS[id]] = fake;
  return makeRunner(id, { command: [process.execPath, join(import.meta.dir, "fake-agent.ts"), id], tools: fake });
};
const calls = () =>
  JSON.parse(readFileSync(join(fake, "calls.json"), "utf8")) as { args: string[]; prompt: string; env: string[]; knowsItch: boolean }[];
const scenario = (name: string) => writeFileSync(join(fake, "scenario"), name);
const request = (id: AgentId, events: string[] = [], session?: string) =>
  runRequest({
    root,
    request: "Jump higher",
    label: "Jump higher",
    runner: fakeFor(id),
    checks,
    session,
    signal: new AbortController().signal,
    onEvent: (event) => events.push(event.text),
  });

/** What each recorded normal run shows, in plain words. */
const NORMAL: Record<AgentId, string[]> = {
  claude: ["Reading note.txt", "Writing note.txt"],
  codex: ["Reading note.txt", "Writing note.txt", "Searching the project"],
  opencode: ["Reading note.txt", "Writing note.txt"],
  gemini: ["Reading note.txt", "Writing note.txt", "Searching the project"],
  grok: ["Reading note.txt", "Writing note.txt", "Searching the project"],
};

for (const { id, name } of AGENTS)
  describe(name, () => {
    test("a normal run becomes a checkpoint, with plain-words steps and the agent's summary", async () => {
      const events: string[] = [];
      const result = await request(id, events);
      expect(result.outcome).toBe("ready");
      expect(result.summary.length).toBeGreaterThan(10);
      expect(result.session).toBeTruthy();
      for (const step of NORMAL[id]) expect(events).toContain(step);
      expect(events).not.toContain("Working");
      expect((await listCheckpoints(root))[0]).toMatchObject({ label: "Jump higher", passed: true });

      // The next request continues the same conversation.
      await request(id, [], result.session);
      expect(calls()[1]!.args).toContain(result.session!);
    });

    test("a refused command doesn't wait for an answer, and the run ends on its own", async () => {
      scenario("refused");
      const result = await fakeFor(id).run({ root, prompt: "git log", signal: AbortSignal.timeout(20000), onEvent: () => {} });
      expect(result.ok).toBe(true);
    });

    test("a run that changes the asset manifest fails and is undone, naming the file", async () => {
      scenario("protected");
      const manifest = join(root, "assets/manifest.json");
      const before = existsSync(manifest) ? readFileSync(manifest, "utf8") : null;
      const result = await request(id);
      expect(result.outcome).toBe("failed");
      expect(result.problems[0]).toContain("assets/manifest.json");
      expect(existsSync(manifest) ? readFileSync(manifest, "utf8") : null).toBe(before);
      expect((await listCheckpoints(root)).filter((one) => one.label === "Jump higher")).toEqual([]);
    });

    test("an error ends the run with the agent's message", async () => {
      scenario("error");
      const result = await fakeFor(id).run({ root, prompt: "hi", signal: AbortSignal.timeout(20000), onEvent: () => {} });
      expect(result.ok).toBe(false);
      expect(result.error?.length).toBeGreaterThan(10);
      expect((await request(id)).outcome).toBe("failed");
    });

    test("the agent gets its own sign-in and nothing else", async () => {
      await request(id);
      const { env } = calls()[0]!;
      expect(env).toContain(KEYS[id]);
      for (const [other, key] of Object.entries(KEYS)) if (other !== id) expect(env).not.toContain(key);
      expect(env).not.toContain("STUDIO_TEST_HOST_PASSWORD");
      // Where the studio keeps the itch.io sign-in.
      expect(calls()[0]!.knowsItch).toBe(false);
      expect(JSON.stringify(calls())).not.toContain("itch-browser");
    });

    test("not signed in is explained before anything runs", async () => {
      delete process.env[KEYS[id]];
      writeFileSync(join(fake, "signed-out"), "");
      process.env.HOME = fake;
      try {
        const status = await fakeFor(id).detect();
        expect(status).toMatchObject({ id, ready: false, version: "9.9.9", reason: notReady(id, "sign-in") });
        expect(status.reason).toContain(AGENTS.find((one) => one.id !== id)!.name);
      } finally {
        process.env.HOME = process.env.USERPROFILE ?? require("node:os").homedir();
      }
    });
  });

test("the same tools read the same in every agent's words", () => {
  const steps = (calls: [string, Record<string, unknown>][]) => calls.map(([tool, input]) => words(toolFrom(tool, input)));
  expect(
    steps([
      ["Read", { file_path: "/x/src/main.ts" }],
      ["read_file", { file_path: "src/main.ts" }],
      ["read", { path: "src/main.ts" }],
    ]),
  ).toEqual(Array(3).fill("Reading main.ts"));
  expect(
    steps([
      ["Write", { file_path: "a/b.ts" }],
      ["replace", { file_path: "b.ts" }],
      ["edit", { filePath: "b.ts" }],
    ]),
  ).toEqual(Array(3).fill("Writing b.ts"));
  expect(
    steps([
      ["Bash", { command: "playtest" }],
      ["run_shell_command", { command: "bun run build" }],
      ["shell", { command: "/bin/zsh -lc 'cat src/level.ts'" }],
    ]),
  ).toEqual(["Playing the game to test it", "Building the game", "Reading level.ts"]);
  expect(
    steps([
      ["Read", { file_path: "shot.png" }],
      ["activate_skill", { name: "phaser-core" }],
      ["skill", { id: "router" }],
    ]),
  ).toEqual(["Looking at a screenshot of the game", "Using the phaser-core guide", "Using the router guide"]);
  const seen: AgentEvent[] = [];
  void seen;
});
