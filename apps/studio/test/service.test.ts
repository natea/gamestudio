/** The studio as a service: health, waiting until it is idle, secrets in a file, backups and the label. */
import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadManifest } from "@studio/core";
import { canShowWindow } from "@studio/playtest";
import { fakeApi, KEY } from "../../../packages/render-higgsfield/test/fake-api.ts";
import { packagedBuild } from "../src/build.ts";
import { FileSecrets } from "../src/home.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const BUILD = { version: "1.2.3", commit: COMMIT, installed: "2026-12-31T10:00:00Z" };
const PASSED = { ok: true, problems: [], fps: 60, responded: ["player.x"], screenshots: [] };
/** Building and playing take no time, unless the test holds them up. */
const quick = {
  build: async (root: string) => {
    await Bun.write(join(root, "dist/index.html"), "<p>game");
    return { ok: true };
  },
  playtest: async () => PASSED,
};
type Made = Awaited<ReturnType<typeof studioFixture>>;

const health = async (made: Made) => (await (await fetch(`http://127.0.0.1:${made.server.port}/health`)).json()) as Record<string, unknown>;
const until = async (what: string, ready: () => unknown) => {
  for (const end = Date.now() + 20000; !(await ready()); await Bun.sleep(50))
    if (Date.now() > end) throw new Error(`Waited too long for ${what}.`);
};
async function newGame(made: Made, name = "Secret Fox") {
  const { id } = (await (await made.call("/api/projects", { description: "A fox", name })).json()) as { id: string };
  await until("the game", async () => (await health(made)).idle);
  return made.studio.project(id);
}
/** The agent works until the returned function is called. */
function slowAgent(made: Made) {
  let finish = () => {};
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  made.agent.next = () => wait;
  return finish;
}

test("the packaged program knows its commit, and when it was installed", () => {
  const folder = mkdtempSync(join(tmpdir(), "studio-build-"));
  const facts = { commit: COMMIT, built: "2026-12-31T09:00:00Z" };
  const program = join(folder, "game-studio");
  expect(packagedBuild("1.2.3", program, facts)).toEqual({ version: "1.2.3", ...facts, installed: undefined });
  writeFileSync(join(folder, "installed"), "2026-12-31T10:00:00Z\n");
  expect(packagedBuild("1.2.3", program, facts).installed).toBe("2026-12-31T10:00:00Z");
});

test("health answers without a key and gives nothing away, and everything else stays locked", async () => {
  const made = await studioFixture({ checks: quick, build: BUILD });
  ends.push(made.clean, made.stop);
  const project = await newGame(made);
  const at = `http://127.0.0.1:${made.server.port}`;
  const answer = await fetch(`${at}/health`);
  expect(answer.status).toBe(200);
  const text = await answer.text();
  expect(JSON.parse(text)).toEqual({ ok: true, ...BUILD, idle: true, busy: 0, backup: null, backupLate: true });
  for (const hidden of ["Fox", project.id, made.folder, made.server.token, "claude"]) expect(text).not.toContain(hidden);

  for (const path of ["/api/state", `/api/projects/${project.id}`, "/api/health"]) expect((await fetch(at + path)).status).toBe(401);
  for (const path of ["/api/drain", "/api/drain/cancel", "/api/projects"])
    expect((await fetch(at + path, { method: "POST", body: "{}" })).status).toBe(401);
  expect((await fetch(`${at}/health`, { method: "POST" })).status).toBe(404);
  expect((await fetch(`${at}/health`, { headers: { origin: "http://evil.test" } })).status).toBe(403);
});

test("a change makes the studio busy, and an asset being made elsewhere does not", async () => {
  const made = await studioFixture({ checks: quick });
  ends.push(made.clean, made.stop);
  made.provider.steps = 1000;
  await made.call("/api/host", { address: "http://127.0.0.1:7860" });
  made.agent.next = ({ root }) => writePlan(root);
  const project = await newGame(made);
  await until("the jobs", () => project.assets.active.length);
  expect(await health(made)).toMatchObject({ idle: true, busy: 0 });

  const finish = slowAgent(made);
  await made.call(`/api/projects/${project.id}/ask`, { text: "Make it blue" });
  // Already before the agent has started.
  expect(await health(made)).toMatchObject({ idle: false, busy: 1 });
  await until("the agent", () => made.agent.prompts.length > 1);
  expect(await health(made)).toMatchObject({ idle: false, busy: 1 });
  finish();
  await until("the change", async () => (await health(made)).idle);
}, 60000);

test("an upload to itch.io is work", async () => {
  const folder = mkdtempSync(join(tmpdir(), "studio-butler-"));
  const butler = join(folder, "butler");
  writeFileSync(butler, `#!/bin/sh\nwhile [ ! -e ${folder}/go ]; do sleep 0.05; done\n`, { mode: 0o755 });
  const made = await studioFixture({ checks: quick, butler });
  ends.push(made.clean, made.stop);
  const project = await newGame(made);
  await Bun.write(join(project.root, "release/credits.html"), "");
  const sending = made.call(`/api/projects/${project.id}/publish`, { target: "me/fox", version: "1.0.0", confirm: "me/fox@1.0.0" });
  await until("the upload", () => project.doing === "Uploading to itch.io");
  expect(await health(made)).toMatchObject({ idle: false, busy: 1 });
  writeFileSync(join(folder, "go"), "");
  expect((await sending).status).toBe(200);
  expect(await health(made)).toMatchObject({ idle: true, busy: 0 });
}, 60000);

test("a drain waits for the change, refuses new ones, and can be cancelled", async () => {
  const made = await studioFixture({ checks: quick });
  ends.push(made.clean, made.stop);
  const project = await newGame(made);
  const finish = slowAgent(made);
  await made.call(`/api/projects/${project.id}/ask`, { text: "Make it blue" });
  await until("the agent", () => made.agent.prompts.length > 1);

  // Too short a wait says who is busy, and the change goes on.
  const first = await (await made.call("/api/drain", { seconds: 0.3 })).json();
  expect(first).toMatchObject({ idle: false, busy: 1, games: [{ name: "Secret Fox" }] });
  for (const [path, body] of [
    [`/api/projects/${project.id}/ask`, { text: "And red" }],
    ["/api/projects", { description: "Another game" }],
    [`/api/projects/${project.id}/rename`, { name: "Wolf" }],
  ] as const) {
    const refused = await made.call(path, body);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toBe("The studio is about to restart. Try again in a minute.");
  }
  expect((await made.call(`/api/projects/${project.id}`)).status).toBe(200);

  let answered = false;
  const drained = made.call("/api/drain", { seconds: 60 }).then(async (answer) => {
    answered = true;
    return answer.json();
  });
  await Bun.sleep(400);
  expect(answered).toBe(false);
  finish();
  expect(await drained).toEqual({ idle: true, busy: 0, games: [] });
  expect((await project.state()).messages.at(-1)?.text).toBe("The game is ready to play.");
  expect((await made.call(`/api/projects/${project.id}/ask`, { text: "And red" })).status).toBe(400);

  await made.call("/api/drain/cancel", {});
  expect((await made.call(`/api/projects/${project.id}/ask`, { text: "And red" })).status).toBe(200);
  await until("the next change", () => made.agent.prompts.length > 2);
}, 60000);

test("a finished asset waits while the studio is about to restart, and enters the game after it", async () => {
  const made = await studioFixture({ checks: quick });
  made.provider.steps = 1000;
  await made.call("/api/host", { address: "http://127.0.0.1:7860" });
  made.agent.next = ({ root }) => writePlan(root);
  const project = await newGame(made);
  await until("the jobs", () => project.assets.active.length && project.assets.active.every((job) => job.state === "running"));
  // Some types wait for a license condition, so not everything in the plan is being made.
  const making = project.assets.active.map((job) => job.asset);
  const versions = () =>
    loadManifest(project.root)
      .assets.filter((asset) => making.includes(asset.id))
      .map((asset) => asset.current);

  await made.call("/api/drain", { seconds: 1 });
  made.provider.steps = 1;
  await until("the finished files", () => project.assets.active.every((job) => job.finished));
  await Bun.sleep(2500);
  expect(versions().some(Boolean)).toBe(false);
  made.stop();

  // Started again. Nobody opens the game or asks for anything.
  const again = await studioFixture({ checks: quick, folder: made.folder, connect: () => made.provider });
  ends.push(again.clean, again.stop);
  const { submits, generated } = made.provider;
  await until("the assets in the game", () => versions().every((version) => version === 1));
  expect(made.provider.submits).toBe(submits);
  expect(made.provider.generated).toBe(generated);
}, 60000);

test("with the file store, a key works after a restart and shows up nowhere else", async () => {
  const api = fakeApi();
  ends.push(api.stop);
  const said: string[] = [];
  const spies = (["log", "error", "warn"] as const).map((name) =>
    spyOn(console, name).mockImplementation((...parts: unknown[]) => void said.push(parts.map(String).join(" "))),
  );
  ends.push(() => {
    for (const spy of spies) spy.mockRestore();
  });
  const folder = mkdtempSync(join(tmpdir(), "studio-file-secrets-"));
  const home = join(folder, "home");
  const options = { checks: quick, folder, higgsfieldApi: api.url, secrets: new FileSecrets(home), secretsIn: "file" as const };
  const made = await studioFixture(options);
  await made.call("/api/host", { address: "http://127.0.0.1:7860", password: "host-password-1" });
  await made.call("/api/higgsfield", { key: KEY });
  made.stop();

  const again = await studioFixture({ ...options, secrets: new FileSecrets(home) });
  ends.push(again.clean, again.stop);
  expect(again.studio.state().higgsfield).not.toBeNull();
  again.agent.next = ({ root }) => writePlan(root);
  const project = await newGame(again);
  const state = await (await again.call("/api/state")).text();
  const seen = [state, JSON.stringify(await project.state()), JSON.stringify(await health(again)), ...again.agent.prompts, ...said].join(
    "\n",
  );
  const holding = (secret: string) =>
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && readFileSync(join(entry.parentPath, entry.name)).includes(secret))
      .map((entry) => join(entry.parentPath, entry.name));
  for (const secret of [KEY, KEY.split(":")[1]!, "host-password-1"]) {
    expect(seen).not.toContain(secret);
    expect(holding(secret)).toEqual([join(home, "secrets.json")]);
  }
}, 60000);

test("a backup is fresh, missed or never made, and only expected where the studio was deployed", async () => {
  const made = await studioFixture({ build: BUILD });
  ends.push(made.clean, made.stop);
  const file = join(made.home.folder, "last-backup");
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600000).toISOString();
  expect(made.studio.backup()).toEqual({ at: null, late: true });
  const fresh = hoursAgo(20);
  writeFileSync(file, fresh);
  expect(await health(made)).toMatchObject({ backup: fresh, backupLate: false });
  const stale = hoursAgo(37);
  writeFileSync(file, stale);
  expect(await health(made)).toMatchObject({ backup: stale, backupLate: true });

  const own = await studioFixture();
  ends.push(own.clean, own.stop);
  expect(own.studio.backup()).toBeNull();
  expect(await health(own)).toMatchObject({ backup: null, backupLate: false });
});

test("a window can only be shown where there is a screen", () => {
  expect(canShowWindow("/usr/bin/chromium", {}, "linux")).toBe(false);
  expect(canShowWindow("/usr/bin/chromium", { DISPLAY: ":0" }, "linux")).toBe(true);
  expect(canShowWindow("/x/headless_shell", { DISPLAY: ":0" }, "linux")).toBe(false);
  expect(canShowWindow("/x/Google Chrome", {}, "darwin")).toBe(true);
});

test("Settings says which build it is, where secrets are and when the last backup was", async () => {
  const made = await studioFixture({ build: BUILD, secretsIn: "file" });
  ends.push(made.clean, made.stop);
  const plain = await studioFixture();
  ends.push(plain.clean, plain.stop);
  const view = await openStudio(made.server.url);
  ends.push(() => view.page.close());
  await view.click("Settings");
  await view.click("This studio");
  await view.see("Version 1.2.3, commit 0123456, installed Dec 31");
  await view.see("Secrets are kept in a file only this computer's user can read.");
  await view.see("The games have never been backed up.");
  writeFileSync(join(made.home.folder, "last-backup"), new Date(Date.now() - 40 * 3600000).toISOString());
  await view.see("a nightly backup was missed");
  writeFileSync(join(made.home.folder, "last-backup"), new Date().toISOString());
  await view.until("a good backup", "document.querySelector('[data-test=backup].good')?.innerText.startsWith('Last backup:')");
  await view.picture("this-studio");

  await view.page.send("Page.navigate", { url: plain.server.url });
  await view.click("Settings");
  await view.click("This studio");
  await view.see("Secrets are kept in the system keychain.");
  expect(await view.page.evaluate<boolean>("document.querySelector('[data-test=backup]') === null")).toBe(true);
  expect(view.errors).toEqual([]);
}, 60000);

test("a development studio is labelled on every screen, and its key opens no other studio", async () => {
  const dev = await studioFixture({ checks: quick, label: 'Development <"1">' });
  const real = await studioFixture({ checks: quick });
  ends.push(dev.clean, real.clean, dev.stop, real.stop);
  await newGame(dev, "Dev Fox");
  await newGame(real, "Real Fox");
  const view = await openStudio(dev.server.url);
  ends.push(() => view.page.close());
  const label = "document.querySelector('nav.labelled [data-test=label]')?.innerText";
  const labelled = `${label} === 'Development <"1">'`;
  await view.see("Dev Fox");
  await view.until("the label", labelled);
  expect(await view.page.evaluate<string>("document.title")).toBe('Development <"1"> - Game Studio');
  expect(await view.text()).not.toContain("Real Fox");
  await view.click("Dev Fox");
  await view.see("All games");
  await view.until("the label in a game", labelled);
  await view.picture("label");
  // Also before it has let anyone in.
  await view.page.evaluate("void (localStorage.clear(), location.reload())");
  await view.see("from its own link");
  await view.until("the label on the locked page", labelled);

  const other = await fetch(`http://127.0.0.1:${real.server.port}/api/state`, { headers: { "x-studio-token": dev.server.token } });
  expect(other.status).toBe(401);
  await view.page.send("Page.navigate", { url: real.server.url });
  await view.see("Real Fox");
  expect(await view.page.evaluate<string>("document.title")).toBe("Game Studio");
  expect(await view.page.evaluate<boolean>(`${label} === undefined && !document.querySelector('.labelled')`)).toBe(true);
  expect(view.errors).toEqual([]);
}, 60000);

test("without a screen, the Release tab says the itch.io page is filled in from another computer", async () => {
  const made = await studioFixture({ checks: quick, canShowWindow: false });
  ends.push(made.clean, made.stop);
  await newGame(made);
  const view = await openStudio(made.server.url);
  ends.push(() => view.page.close());
  await view.click("Secret Fox");
  await view.click("Release");
  await view.see("The studio runs on a computer without a screen");
  expect(await view.text()).not.toContain("A separate browser window opens");
  expect(view.errors).toEqual([]);
}, 60000);
