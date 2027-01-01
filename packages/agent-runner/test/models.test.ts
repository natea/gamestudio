import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENTS, type AgentId, isModelName, type ModelChoice, makeRunner, servedModels } from "../src/index.ts";

const base = mkdtempSync(join(tmpdir(), "studio-models-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const DIRS: Record<AgentId, string> = {
  claude: "CLAUDE_CONFIG_DIR",
  codex: "CODEX_HOME",
  opencode: "OPENCODE_FAKE_DIR",
  gemini: "GEMINI_FAKE_DIR",
  grok: "GROK_BUILD_FAKE_DIR",
};

let here = "";
let count = 0;
let server: ReturnType<typeof Bun.serve>;
let ollama = false;
let room = 65536;
let address = "";
beforeEach(() => {
  here = join(base, String(count++));
  mkdirSync(join(here, "src"), { recursive: true });
  ollama = false;
  room = 65536;
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (ollama && pathname === "/v1/models") return Response.json({ data: [{ id: "qwen:35b" }, { id: "asleep" }] });
      if (ollama && pathname === "/api/ps") return Response.json({ models: [{ name: "qwen:35b", context_length: room }] });
      if (request.headers.get("authorization") !== "Bearer right") return new Response("no", { status: 401 });
      if (pathname === "/v1/models") return Response.json({ data: [{ id: "qwen4-35b-a3b", max_model_len: 1048576 }] });
      return new Response("", { status: 404 });
    },
  });
  address = `http://127.0.0.1:${server.port}/v1`;
});
afterEach(() => server.stop(true));

const runner = (id: AgentId, model?: ModelChoice) => {
  process.env[DIRS[id]] = here;
  return makeRunner(id, { command: [process.execPath, join(import.meta.dir, "fake-agent.ts"), id], tools: here, model });
};
const go = (id: AgentId, model?: ModelChoice, session?: string) =>
  runner(id, model).run({ root: here, prompt: "hi", session, signal: AbortSignal.timeout(20000), onEvent: () => {} });
const last = () =>
  (JSON.parse(readFileSync(join(here, "calls.json"), "utf8")) as { args: string[]; env: string[]; shell?: string }[]).at(-1)!;
const config = () => JSON.parse(readFileSync(join(here, "opencode.json"), "utf8"));

for (const { id, name } of AGENTS)
  test(`${name} is given the chosen model, in new and continued conversations, and none by default`, async () => {
    await go(id);
    expect(last().args).not.toContain("--model");
    for (const session of [undefined, "earlier"]) {
      await go(id, { model: "some/model" }, session);
      const { args } = last();
      expect(args[args.indexOf("--model") + 1]).toBe("some/model");
      if (session) expect(args).toContain(session);
    }
  });

test("OpenCode always runs its own server, so the studio's rules are read", async () => {
  await go("opencode");
  expect(last().args).toContain("--standalone");
  expect(config().permission.edit["studio.json"]).toBe("deny");
  expect(config().permission.execute).toBe("deny");
  expect(config().providers).toBeUndefined();
  if (process.platform !== "win32") expect(last().shell).toBe("/bin/sh");
});

test("OpenCode uses the user's own model server, with its context, and keeps the key out of the file", async () => {
  const opencode = runner("opencode", { model: "qwen4-35b-a3b", server: { address, key: "right" } });
  const status = await opencode.detect();
  expect(status.ready).toBe(true);
  expect(status.note).toContain("1,048,576 tokens");
  await opencode.run({ root: here, prompt: "hi", signal: AbortSignal.timeout(20000), onEvent: () => {} });
  expect(last().args).toContain("studio/chosen");
  expect(last().env).toContain("STUDIO_MODEL_KEY");
  const written = config();
  expect(written.providers.studio.settings).toEqual({ baseURL: address, apiKey: "{env:STUDIO_MODEL_KEY}" });
  expect(written.providers.studio.models.chosen).toMatchObject({ modelID: "qwen4-35b-a3b", limit: { context: 1048576, output: 32000 } });
  expect(written.permission.edit["studio.json"]).toBe("deny");
});

test("a server that is off, refuses the key or lacks the model is explained", async () => {
  const reason = async (model: string, key?: string) => (await runner("opencode", { model, server: { address, key } }).detect()).reason;
  expect(await reason("qwen4-35b-a3b")).toContain("asks for a key");
  expect(await reason("qwen4-35b-a3b", "wrong")).toContain("refused this key");
  expect(await reason("other", "right")).toContain("It has: qwen4-35b-a3b");
  server.stop(true);
  expect(await reason("qwen4-35b-a3b", "right")).toContain("doesn't answer");
});

test("Ollama's loaded models tell their context, and the user's own number fills in for the rest", async () => {
  ollama = true;
  expect(await servedModels({ address })).toEqual([{ id: "qwen:35b", context: 65536 }, { id: "asleep" }]);
  const note = async (model: string, context?: number) => (await runner("opencode", { model, server: { address, context } }).detect()).note;
  expect(await note("qwen:35b")).toContain("65,536");
  // The server's own limit holds, whatever the user typed.
  expect(await note("qwen:35b", 100000)).toContain("65,536");
  expect(await note("asleep", 100000)).toContain("100,000");
});

test("a context that is unknown or too small to build a game is refused", async () => {
  ollama = true;
  const reason = async (model: string, context?: number) =>
    (await runner("opencode", { model, server: { address, context } }).detect()).reason;
  expect(await reason("asleep")).toContain("doesn't say how much context");
  room = 32768;
  expect(await reason("qwen:35b", 100000)).toContain("has a context of 32,768 tokens");
});

test("a model name can't be a flag or hold spaces", () => {
  for (const good of ["opus", "qwen4:35b-a3b-q4_K_M", "Qwen/Qwen4-35B-A3B-FP8", "claude-opus-5-5[effort=high]"])
    expect(isModelName(good)).toBe(true);
  for (const bad of ["", "--auto", "a b", "a\nb"]) expect(isModelName(bad)).toBe(false);
});

test("agents list their models without a request, and one that can't has none", async () => {
  expect(await runner("claude").models()).toEqual([
    { name: "opus", label: "Opus 5.6", about: "For complex work", isDefault: true },
    { name: "sonnet", label: "Sonnet 5.6", about: "Most efficient", isDefault: false },
  ]);
  // Codex marks some as not for choosing.
  expect(await runner("codex").models()).toEqual([{ name: "gpt-6.3-astra", label: "GPT-6.3-Astra", about: "Most capable." }]);
  expect((await runner("opencode").models()).map((one) => one.name)).toEqual(["anthropic/claude-opus-5-6", "openai/gpt-6.3-astra"]);
  expect(await runner("gemini").models()).toEqual([]);
  expect(await runner("grok").models()).toEqual([]);
  // No prompt reached any of them.
  expect(existsSync(join(here, "calls.json"))).toBe(false);
});

test("an agent that changed how it lists its models has none, and no error", async () => {
  writeFileSync(join(here, "changed"), "");
  expect(await runner("claude").models()).toEqual([]);
  const other = makeRunner("codex", { command: [process.execPath, "-e", "console.log('{}')"], tools: here });
  expect(await other.models()).toEqual([]);
});
