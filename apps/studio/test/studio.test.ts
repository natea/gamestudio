import { afterEach, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultPolicy, loadManifest, openProject } from "@studio/core";
import { WanGPProvider } from "@studio/render-wangp";
import { openStudio } from "./browser.ts";
import { edit, studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
async function fixture(options?: Parameters<typeof studioFixture>[0]) {
  const made = await studioFixture(options);
  ends.push(made.clean, made.stop);
  return made;
}
async function browse(url: string, size?: { width: number; height: number }) {
  const made = await openStudio(url, size);
  ends.push(() => made.page.close());
  return made;
}

/** Files in a folder that contain a text. */
const search = (folder: string, text: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.includes("node_modules"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => readFileSync(path).includes(text));

test("a new user without a render host reaches a playable game, changes it and stops a change", async () => {
  const { server, agent, folder, studio } = await fixture();
  agent.ready = false;
  await studio.checkAgent();
  const user = await browse(server.url);

  // First run: the agent is missing, then installed. The host is optional.
  await user.until("what to install", `document.querySelector('[data-test=needs-setup]')`);
  expect(await user.text()).toContain("https://claude.com/claude-code");
  await user.picture("first-run");
  agent.ready = true;
  await user.click("Check again");
  await user.click("Continue without it");
  await user.until("host setup to close", `!document.querySelector('[data-test=host-setup]')`);

  // An engine that is not supported is refused before any file exists.
  await user.fill("#description", "A racing game made with Unity");
  await user.click("Make the game");
  await user.until("the refusal", `document.querySelector('.problem')`);
  expect(existsSync(join(folder, "Games")) ? readdirSync(join(folder, "Games")) : []).toEqual([]);

  agent.next = ({ root }) => writePlan(root);
  await user.fill("#description", "A fox collects glowing berries in a forest");
  await user.click("Make the game");
  await user.see("2D, with Phaser");
  await user.see("The game is ready to play.", 90);
  await user.until("the game", `document.querySelector('iframe')`);
  await Bun.sleep(1500);
  await user.picture("play");
  const [id] = readdirSync(join(folder, "Games"));
  const root = join(folder, "Games", id!);
  expect(openProject(root).intent).toBe("commercial");
  expect(loadManifest(root).assets.map((asset) => asset.id)).toEqual(["hero", "theme", "jump"]);

  // A change shows a new build and is sent to the agent as written.
  const first = await user.page.evaluate<string>("document.querySelector('iframe').src");
  agent.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// falls faster\n`);
  await user.fill(".chat textarea", "Make the fox fall faster after a jump");
  await user.click("Send");
  await user.until("a new build", `document.querySelector('iframe').src !== ${JSON.stringify(first)}`, 60);
  expect(agent.prompts.at(-1)).toBe("Make the fox fall faster after a jump");

  // Stop returns to the last version that passed.
  agent.next = async ({ root, signal }) => {
    edit(root, "src/main.ts", () => "broken(");
    await new Promise((resolve) => signal.addEventListener("abort", resolve));
  };
  await user.fill(".chat textarea", "Add a dragon");
  await user.click("Send");
  await user.until("the work", `document.querySelector('[data-test=work]')`);
  await Bun.sleep(300);
  await user.click("Stop");
  await user.see("Stopped. The game is back", 30);
  expect(readFileSync(join(root, "src/main.ts"), "utf8")).toEndWith("// falls faster\n");

  // Going back restores the first version and keeps the later one in the list.
  await user.click("History");
  await user.picture("history");
  await user.page.evaluate(
    `[...document.querySelectorAll('.history li')].find((one) => one.innerText.includes('First playable')).querySelector('button').click()`,
  );
  await user.see('Back to "First playable version"', 60);
  expect(readFileSync(join(root, "src/main.ts"), "utf8")).not.toContain("falls faster");
  expect(await user.text()).toContain("Make the fox fall faster");
  expect(user.errors).toEqual([]);
}, 240000);

test("by default a new game's assets are made as soon as it is ready, except those that need the user", async () => {
  const { agent, provider, studio, call, folder } = await fixture();
  provider.steps = 1;
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox collects glowing berries" })).json()) as { id: string };
  const root = join(folder, "Games", id);
  const project = await studio.project(id);
  for (let i = 0; i < 300 && !existsSync(join(root, ".studio", "jobs.json")); i++) await Bun.sleep(100);
  // The sound effect needs license conditions confirmed, so it waits for the user.
  expect(
    project.assets
      .list()
      .map((job) => job.asset)
      .sort(),
  ).toEqual(["hero", "theme"]);
  for (let i = 0; i < 600 && loadManifest(root).assets.filter((asset) => asset.current).length < 2; i++) await Bun.sleep(100);
  expect(
    loadManifest(root)
      .assets.filter((asset) => asset.current)
      .map((asset) => asset.id)
      .sort(),
  ).toEqual(["hero", "theme"]);

  // The next change does not ask again for assets that were already made or tried.
  for (let i = 0; i < 300 && (await project.state()).work; i++) await Bun.sleep(100);
  const jobs = project.assets.list().length;
  agent.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// faster\n`);
  await project.ask("Make the fox faster");
  expect(project.assets.list().length).toBe(jobs);
}, 120000);

test("assets are approved, followed, compared, redone, held back and released", async () => {
  const made = await fixture();
  const { server, agent, provider, folder, studio } = made;
  provider.steps = 2;
  await studio.setHost({ address: "http://127.0.0.1:7860" });
  agent.next = ({ root }) => writePlan(root);
  const user = await browse(server.url);

  // The user asks to approve each asset, as with a paid service, from the settings.
  await user.click("Settings");
  await user.click("How games are made");
  await user.page.evaluate(`document.querySelector('[data-test=ask-before-making]').click()`);
  await user.until("the setting saved", `document.querySelector('[data-test=ask-before-making]').checked`);
  expect(studio.settings.askBeforeMaking).toBe(true);
  await user.click("← Back to your games");
  await user.until("the settings to close", `!document.querySelector('.settings')`);

  await user.fill("#description", "A fox collects glowing berries in a forest");
  await user.click("Make the game");
  await user.see("The game is ready to play.", 90);
  const root = join(folder, "Games", readdirSync(join(folder, "Games"))[0]!);

  // Nothing starts before approval. The sound effect needs license conditions first.
  await user.click("Assets", ".tabs");
  await user.until("the list", `document.querySelectorAll('.asset').length === 3`);
  expect(provider.submits).toBe(0);
  const conditions = `document.querySelectorAll('[data-asset=jump] [data-test=conditions] button').length`;
  expect(await user.page.evaluate<number>(conditions)).toBe(2);
  // Each asset says where it stands, under a heading for its group, and the top line counts what is in the game.
  const label = (id: string) => `document.querySelector('[data-asset=${id}] [data-test=standing]')?.textContent.trim()`;
  expect(await user.page.evaluate<string>(label("hero"))).toBe("Not made yet");
  expect(await user.page.evaluate<string>(`document.querySelector('[data-group=todo] h3').textContent.trim()`)).toBe(
    "Not in the game yet 2",
  );
  expect(await user.page.evaluate<string>(`document.querySelector('[data-group=attention] h3').textContent.trim()`)).toBe(
    "Needs your attention 1",
  );
  expect(await user.page.evaluate<string>(`document.querySelector('[data-test=made]').textContent.trim()`)).toBe("0 of 3 are in the game.");
  await user.picture("assets");
  await user.click("Make 2 assets");
  await user.until("progress", `document.querySelector('progress')`);
  await user.until("the sprite in the game", `document.querySelector('[data-asset=hero] .current img')`, 90);
  await user.until("the music in the game", `document.querySelector('[data-asset=theme] .current audio')`, 90);
  expect(provider.generated).toBe(2);
  expect(await user.page.evaluate<string>(label("hero"))).toBe("In the game");
  expect(await user.page.evaluate<string>(`document.querySelector('[data-group=done] h3').textContent.trim()`)).toBe("In the game 2");
  expect(await user.page.evaluate<string>(`document.querySelector('[data-test=made]').textContent.trim()`)).toBe("2 of 3 are in the game.");
  const code = readFileSync(join(root, "src/main.ts"), "utf8");

  // Another version with a note, side by side with the first.
  await user.click("Make again", "[data-asset=hero]");
  await user.fill("[data-asset=hero] .inline input", "with a red scarf");
  await user.click("Make again", "[data-asset=hero] .inline");
  await user.until("two versions", `document.querySelectorAll('[data-asset=hero] .versions img').length === 2`, 90);
  expect([...provider.jobs.values()].at(-1)!.request.prompt).toContain("with a red scarf");
  await user.picture("compare");
  await user.click("Use this", "[data-asset=hero]");
  await user.until("version 1 again", `document.querySelector('[data-asset=hero] figure').classList.contains('current')`, 60);
  expect(readFileSync(join(root, "src/main.ts"), "utf8")).toBe(code);

  // A blocked model is held back with the reason, and the game keeps what it had.
  provider.models = [{ role: "generation", model: "qwen_image_21" }];
  await user.click("Make again", "[data-asset=hero]");
  await user.click("Make again", "[data-asset=hero] .inline");
  await user.until("the reason", `document.querySelector('[data-asset=hero] [data-test=reason]')`, 60);
  expect(await user.text()).toContain("Qwen Research License");
  expect(loadManifest(root).assets[0]).toMatchObject({ current: 1 });
  await user.picture("held-back");

  // Host loss leaves the game playable, and the job comes back by itself.
  provider.models = null;
  provider.steps = 1;
  provider.offline = true;
  await user.click("This is true", "[data-asset=jump]");
  await user.until("one condition left", `${conditions} === 1`);
  await user.click("This is true", "[data-asset=jump]");
  await user.until("no conditions left", `${conditions} === 0`);
  await user.click("Make 1 asset");
  await user.until("disconnected", `document.querySelector('[data-asset=jump] .tag.disconnected')`);
  provider.offline = false;
  provider.models = [{ role: "generation", model: "stable_audio3_small_sfx" }];
  await user.until("an end", `document.querySelector('[data-asset=jump] .versions audio')`, 60);
  await user.until("the cost", `document.querySelector('[data-test=cost]')`);

  // Release: the finished folder has credits with the required notice and no host address.
  await user.click("Release", ".tabs");
  await user.click("Make the release");
  await user.until("the release", `document.querySelector('[data-test=released]')`, 90);
  await user.picture("release");
  const release = join(root, "release");
  expect(readFileSync(join(release, "credits.html"), "utf8")).toContain("Made with");
  expect(search(release, "127.0.0.1:7860")).toEqual([]);
  expect(user.errors).toEqual([]);
}, 400000);

test("a restart keeps the conversation and undoes a half-made change", async () => {
  const one = await fixture();
  one.agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await one.call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await one.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  const main = join(project.root, "src/main.ts");
  const good = readFileSync(main, "utf8");
  one.agent.next = async ({ root }) => {
    edit(root, "src/main.ts", () => "half");
    await new Promise(() => {});
  };
  void project.ask("Add a dragon");
  while (readFileSync(main, "utf8") === good) await Bun.sleep(50);

  // The second studio stands in for the first one after a crash.
  const two = await fixture({ folder: one.folder });
  const again = await two.studio.project(id);
  const state = await again.state();
  expect(readFileSync(main, "utf8")).toBe(good);
  expect(state.messages.map((message) => message.text)).toContain("Add a dragon");
  expect(state.messages.at(-1)!.text).toContain("Ask again");
  expect(state.preview).not.toBeNull();
}, 120000);

test("a held back file enters the game when a new license list clears its model", async () => {
  const one = await fixture();
  one.agent.next = ({ root }) => writePlan(root);
  await one.studio.setHost({ address: "http://127.0.0.1:7860" });
  one.studio.setLimits({ askBeforeMaking: true });
  one.provider.models = [{ role: "generation", model: "a_new_model" }];
  const { id } = (await (await one.call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await one.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  project.assets.approve(["hero"]);
  while (project.assets.list()[0]!.state !== "quarantined") await Bun.sleep(100);
  one.stop();
  defaultPolicy.models.push({
    id: "new",
    name: "New",
    match: ["a_new_model"],
    class: "allowed",
    license: "MIT",
    link: "https://example.com",
    reviewed: "2026-01-01",
  });
  ends.push(() => defaultPolicy.models.pop());
  const two = await fixture({ folder: one.folder });
  await two.studio.project(id);
  const end = Date.now() + 30000;
  while (loadManifest(project.root).assets[0]!.current !== 1 && Date.now() < end) await Bun.sleep(100);
  expect(loadManifest(project.root).assets[0]!.current).toBe(1);
}, 90000);

test("only the studio's own page can use it", async () => {
  const { server, call } = await fixture();
  const at = `http://127.0.0.1:${server.port}`;
  expect((await fetch(`${at}/api/state`)).status).toBe(401);
  expect((await call("/api/state", undefined, { "x-studio-token": "wrong" })).status).toBe(401);
  expect((await call("/api/state", undefined, { origin: "http://evil.example" })).status).toBe(403);
  expect((await call("/api/state", undefined, { origin: "null" })).status).toBe(403);
  expect((await call("/api/state", undefined, { host: "evil.example" })).status).toBe(403);
  expect((await call("/api/projects/..%2F..%2Fetc/ask", { text: "x" })).status).toBe(400);
  expect((await call("/../package.json")).status).toBe(404);
  expect((await call("/api/state")).status).toBe(200);
});

test("the host password stays in the keychain", async () => {
  const PASSWORD = "correct-horse-battery";
  const made = await fixture({ connect: undefined });
  const { call, secrets, folder, agent } = made;
  const wangp = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/auth/login" && request.method === "GET") return new Response('<input type="hidden" name="csrf" value="c1">');
      if (pathname === "/auth/login")
        return (await request.formData()).get("password") === PASSWORD
          ? new Response(null, { status: 303, headers: { "set-cookie": "wangp=yes; Path=/", location: "/" } })
          : new Response("Wrong", { status: 401 });
      if (!request.headers.get("cookie")?.includes("wangp=yes")) return Response.json({ detail: "sign in" }, { status: 401 });
      return Response.json({ bridge: "0.1.0", wangp: "21.33", gpu: "Test GPU", ready: true, reason: "", deepy: "prime" });
    },
  });
  ends.push(() => wangp.stop(true));
  const logs: string[] = [];
  const { log, error } = console;
  console.log = console.error = (...parts: unknown[]) => void logs.push(parts.join(" "));
  ends.push(() => Object.assign(console, { log, error }));

  const address = `http://127.0.0.1:${wangp.port}`;
  const bad = (await (await call("/api/host", { address, password: "wrong" })).json()) as { health: { ready: boolean } };
  expect(bad.health.ready).toBe(false);
  const answer = await (await call("/api/host", { address, password: PASSWORD })).text();
  expect(JSON.parse(answer).health).toMatchObject({ ready: true, gpu: "Test GPU" });
  expect(secrets.values.get(address)).toBe(PASSWORD);
  expect(new WanGPProvider({ address, password: PASSWORD }).toString()).not.toContain(PASSWORD);

  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  await project.release();
  // Nothing on disk, in an answer, in a log or in what the agent was told.
  expect(search(folder, PASSWORD)).toEqual([]);
  expect(search(project.root, address)).toEqual([]);
  expect([answer, await (await call("/api/state")).text(), ...logs, ...agent.prompts].join("\n")).not.toContain(PASSWORD);

  // A public address without encryption is refused and changes nothing.
  const refused = await call("/api/host", { address: "http://wangp.example.com", password: PASSWORD });
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { error: string }).error).toContain("HTTPS");
  expect(secrets.values.size).toBe(1);

  await call("/api/host/remove", {});
  expect(secrets.values.size).toBe(0);
}, 120000);

test("an upload to itch.io needs the exact destination and version", async () => {
  const { call, agent, studio } = await fixture();
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  while ((await project.state()).work) await Bun.sleep(100);
  const answer = await call(`/api/projects/${id}/publish`, { target: "me/fox", version: "1.0.0", confirm: "me/fox@0.9.0" });
  expect(answer.status).toBe(400);
  expect(await answer.text()).toContain("Confirm the destination");
}, 60000);
