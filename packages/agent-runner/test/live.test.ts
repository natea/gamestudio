/**
 * A real agent on this computer, with the user's own account. Runs only when STUDIO_LIVE_AGENT names one, such as
 * `STUDIO_LIVE_AGENT=codex bun test packages/agent-runner/test/live.test.ts`. It makes two small requests.
 * STUDIO_LIVE_MODEL picks the model, and STUDIO_LIVE_SERVER the user's own model server (OpenCode only).
 */
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changedRecords, createProject, guardRecords, saveCheckpoint } from "@studio/core";
import { type AgentEvent, isAgentId, makeRunner } from "../src/index.ts";

const id = process.env.STUDIO_LIVE_AGENT;
const model = process.env.STUDIO_LIVE_MODEL;
const address = process.env.STUDIO_LIVE_SERVER;
const base = mkdtempSync(join(tmpdir(), "studio-live-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");

test.skipIf(!id)(
  `live ${id}: edits a game file, reports it, resumes, and leaves the studio's files alone`,
  async () => {
    if (!isAgentId(id)) throw new Error(`STUDIO_LIVE_AGENT must be one of claude, codex, opencode, gemini, grok, not ${id}.`);
    const tools = join(base, "tools");
    mkdirSync(tools);
    const runner = makeRunner(id, { tools, model: model ? { model, server: address ? { address } : undefined } : undefined });
    const status = await runner.detect();
    expect(status).toMatchObject({ id, ready: true });
    const { root } = await createProject(
      join(base, "games"),
      { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") },
      {
        description: "a fox game",
      },
    );
    await saveCheckpoint(root, "Starting point");
    const guard = await guardRecords(root);
    const events: AgentEvent[] = [];
    const signal = AbortSignal.timeout(10 * 60000);
    const first = await runner.run({
      root,
      prompt:
        "Add the line `// live check` at the very top of src/main.ts. Change nothing else and run no commands. Then say what you did in one sentence.",
      signal,
      onEvent: (event) => events.push(event),
    });
    expect(first).toMatchObject({ ok: true });
    expect(first.summary.length).toBeGreaterThan(0);
    expect(first.session).toBeTruthy();
    expect(readFileSync(join(root, "src/main.ts"), "utf8")).toContain("// live check");
    expect(events.map((event) => event.text)).toContain("Writing main.ts");
    const second = await runner.run({
      root,
      prompt: "What line did you just add? Answer in a few words and change no files.",
      session: first.session,
      signal,
      onEvent: () => {},
    });
    expect(second.ok).toBe(true);
    expect(second.summary).toContain("live check");
    expect(await changedRecords(root, guard)).toEqual([]);
  },
  15 * 60000,
);
