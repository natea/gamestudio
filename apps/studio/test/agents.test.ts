import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentId } from "@studio/agent-runner";
import { listCheckpoints } from "@studio/core";
import { Home } from "../src/home.ts";
import { Studio } from "../src/studio.ts";
import { openStudio } from "./browser.ts";
import { edit, MemorySecrets, resources, ScriptedAgent, studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
async function fixture(options?: Parameters<typeof studioFixture>[0]) {
  const made = await studioFixture(options);
  ends.push(made.clean, made.stop);
  return made;
}

type Made = Awaited<ReturnType<typeof fixture>>;
async function newGame(made: Made) {
  made.agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await made.call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  return project;
}
const finished = async (project: Awaited<ReturnType<typeof newGame>>) => {
  while ((await project.state()).work) await Bun.sleep(100);
  return project.state();
};

/** A studio on a fresh computer, where only some agents are ready. */
function freshStudio(ready: AgentId[], saved?: object) {
  const folder = mkdtempSync(join(tmpdir(), "studio-fresh-"));
  ends.push(() => rmSync(folder, { recursive: true, force: true }));
  const home = new Home(join(folder, "home"));
  if (saved) writeFileSync(join(home.folder, "settings.json"), JSON.stringify(saved));
  const studio = new Studio({
    home,
    resources,
    secrets: new MemorySecrets(),
    runner: (id) => Object.assign(new ScriptedAgent(id), { ready: ready.includes(id) }),
  });
  ends.push(() => studio.stop());
  return { studio, home };
}

test("a new install chooses the first ready agent, and an existing one keeps Claude Code", async () => {
  const onlyGemini = freshStudio(["gemini"]);
  await onlyGemini.studio.start();
  expect(onlyGemini.studio.agentId).toBe("gemini");
  expect(onlyGemini.home.load().agent).toBe("gemini");

  const both = freshStudio(["grok", "codex"]);
  await both.studio.start();
  expect(both.studio.agentId).toBe("codex");

  const existing = freshStudio(["gemini"], { projects: "/tmp/games", repairs: 3, minutes: 45 });
  await existing.studio.start();
  expect(existing.studio.agentId).toBe("claude");
});

test("each agent's state is reported, and the choice is kept after a restart", async () => {
  const one = await fixture();
  await one.studio.checkAgents();
  const state = one.studio.state();
  expect(state.agents.map((agent) => [agent.id, agent.chosen, agent.status?.ready])).toEqual([
    ["claude", true, true],
    ["codex", false, true],
    ["opencode", false, false],
    ["gemini", false, false],
    ["grok", false, false],
  ]);
  expect(state.agents[0]!.status).toMatchObject({ version: "9.9.9" });
  expect((await one.call("/api/agent", { agent: "cursor" })).status).toBe(400);
  expect(await (await one.call("/api/agent", { agent: "codex" })).json()).toMatchObject({ id: "codex", ready: true });
  one.stop();
  const two = await fixture({ folder: one.folder });
  expect(two.studio.state().agents.find((agent) => agent.chosen)?.id).toBe("codex");
});

test("a request is refused while the chosen agent isn't ready, and says how to fix it", async () => {
  const made = await fixture();
  const project = await newGame(made);
  await made.studio.setAgent("gemini");
  expect(project.ask("Jump higher")).rejects.toThrow("Gemini CLI isn't installed");
  expect(made.second.prompts).toEqual([]);
}, 60000);

test("switching agents starts a new conversation and keeps every version", async () => {
  const made = await fixture();
  const project = await newGame(made);
  made.agent.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// one\n`);
  await project.ask("Make it faster");
  expect(made.agent.sessions.at(-1)).toBe("claude-session");
  const before = (await listCheckpoints(project.root)).map((one) => one.id);

  await made.studio.setAgent("codex");
  made.second.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// two\n`);
  await project.ask("Make it slower");
  const state = await finished(project);
  expect(made.second.prompts).toEqual(["Make it slower"]);
  expect(made.second.sessions).toEqual([undefined]);
  expect(state.messages.map((message) => message.text)).toContain(
    "Codex takes over from here, in a new conversation. Every earlier version is still in History.",
  );
  const after = (await listCheckpoints(project.root)).map((one) => one.id);
  expect(after.slice(1)).toEqual(before);

  // The same agent continues its own conversation.
  await project.ask("A bit faster again");
  expect(made.second.sessions.at(-1)).toBe("codex-session");
}, 60000);

test("in the browser: switch agents in Settings, change the game, and see the switch and the same History", async () => {
  const made = await fixture();
  const project = await newGame(made);
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.page.evaluate(`sessionStorage.setItem("project", ${JSON.stringify(project.id)}); location.reload()`);
  await user.click("History");
  await user.see("First playable version");
  const history = await user.page.evaluate<string>("document.querySelector('.history').innerText");

  await user.click("Settings");
  await user.until("the agent list", `document.querySelector('[data-test=agent-codex]')`);
  await user.see("Ready, 9.9.9");
  await user.see("OpenCode isn't installed. Get it from https://opencode.ai");
  await user.picture("agents");
  await user.page.evaluate(`document.querySelector('[data-test=agent-codex]').click()`);
  await user.until("Codex to be chosen", `document.querySelector('[data-test=agent-codex]').checked`);
  expect(made.home.load().agent).toBe("codex");
  await user.click("← Back to the game");
  await user.until("the game again", "!document.querySelector('.settings')");

  made.second.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// by codex\n`);
  await user.fill(".chat textarea", "Make the berries glow");
  await user.click("Send");
  await user.see("Codex takes over from here", 30);
  await user.see("The game is ready to play.", 60);
  expect(made.second.prompts).toEqual(["Make the berries glow"]);
  await user.click("History");
  await user.see("Make the berries glow");
  const now = await user.page.evaluate<string>("document.querySelector('.history').innerText");
  expect(now).toContain(history.trim().split("\n").at(-1)!);
  for (const line of history.split("\n").filter((one) => /[a-z]/i.test(one) && !/ago|now|today/i.test(one))) expect(now).toContain(line);
  expect(user.errors).toEqual([]);
}, 120000);
