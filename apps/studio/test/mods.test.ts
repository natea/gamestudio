import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as core from "@studio/core";
import { confirmation } from "../src/project.ts";
import { CODE, modStudio, WISH } from "./mod-setup.ts";
import { edit } from "./setup.ts";

const ends: (() => unknown)[] = [];
let made: Awaited<ReturnType<typeof modStudio>>;
beforeEach(async () => {
  made = await modStudio();
  ends.push(
    () => made.clean(),
    () => made.stop(),
  );
});
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
const root = (id: string) => join(made.folder, "Games", id);
const last = async (id: string) => (await made.settled(id)).messages.at(-1)!;

test("a description that asks for a mod makes a tested one, with its pictures and file", async () => {
  const id = await made.mod();
  const state = await made.settled(id);
  expect(state.info).toMatchObject({ kind: "minecraft", minecraft: { version: "26.4.1" } });
  expect(state.mod).toMatchObject({
    version: "26.4.1",
    loader: "0.20.1",
    fabricApi: "0.170.1+26.4.1",
    shown: { screenshots: ["0000_world.png"] },
  });
  expect(state.preview).toBeNull();
  expect(made.agent.prompts[0]).toContain(WISH);
  expect(made.agent.prompts[0]).toContain("server test");

  // What another computer downloads is the tested file, byte for byte.
  const { name, sha512 } = state.mod!.shown!;
  const response = await made.call(`/api/projects/${id}/mod/${encodeURIComponent(name)}`);
  expect(
    createHash("sha512")
      .update(await response.bytes())
      .digest("hex"),
  ).toBe(sha512);
  expect((await made.call(`/api/projects/${id}/mod/0000_world.png`)).status).toBe(200);
  expect((await made.call(`/api/projects/${id}/mod/${encodeURIComponent("../../studio.json")}`)).status).toBe(404);
});

test("the tools are set up only after the user agrees, and nothing is made before", async () => {
  made.workshop.ready = false;
  expect((await made.ask("projects", { description: WISH })).body).toEqual({ needs: "minecraft-setup" });
  expect(made.workshop.setups).toBe(0);
  expect((await made.ask("state")).body.projects).toEqual([]);
  // A web game needs none of it.
  await made.ask("minecraft/setup", {});
  await made.ask("minecraft/setup", {});
  expect(made.studio.busy()).toMatchObject([{ name: "The Minecraft tools" }]);
  while (!made.workshop.ready) await Bun.sleep(20);
  expect(made.workshop.setups).toBe(1);
  expect(await made.mod()).toBe("fox-whistle");
});

test("an unsupported computer, a plugin and another loader are refused with a reason", async () => {
  const refused = async (description: string, more = {}) => {
    const { status, body } = await made.ask("projects", { description, ...more });
    expect(status).toBe(400);
    return body.error as string;
  };
  expect(await refused("a Minecraft plugin for my Paper server")).toContain("Server plugins");
  expect(await refused("lamps for NeoForge", { kind: "minecraft" })).toContain("NeoForge");
  made.workshop.supported = false;
  expect(await refused(WISH)).toContain("Linux");
  expect((await made.ask("minecraft/setup", {})).status).toBe(400);
  expect((await made.ask("state")).body.projects).toEqual([]);
});

test("a change that fails goes to the agent, and after its last try the mod is back as it was", async () => {
  const id = await made.mod();
  const before = (await made.settled(id)).mod!.shown!.sha512;
  await made.ask("limits", { repairs: 1, minutes: 5 });
  made.workshop.gradle.server = { code: 1, log: "calls_foxes failed at 1, 2, 3! Fox did not come\n= 3 GAME TESTS COMPLETE" };
  made.agent.prompts = [];
  await made.ask(`projects/${id}/ask`, { text: "Make it louder" });
  const message = await last(id);
  expect(made.agent.prompts).toHaveLength(2);
  expect(made.agent.prompts[1]).toContain("Fox did not come");
  expect(message.text).toContain("so the mod is back");
  const state = await made.settled(id);
  expect(state.mod!.shown!.sha512).toBe(before);
  expect(readFileSync(join(root(id), CODE), "utf8")).not.toContain("Change 2");
});

test("going back to an earlier version tests it again", async () => {
  const id = await made.mod();
  await made.ask(`projects/${id}/ask`, { text: "Another change" });
  const { checkpoints } = await made.settled(id);
  made.workshop.gradle.asked = [];
  expect((await made.ask(`projects/${id}/restore`, { checkpoint: checkpoints[1]!.id })).status).toBe(200);
  expect((await last(id)).text).toContain("Back to");
  expect(made.workshop.gradle.asked).toContain("testFileInGame on a screen");
});

test("a release says what is missing, holds one file, and notices later changes", async () => {
  const id = await made.mod();
  const release = async (version: string) => {
    await made.ask(`projects/${id}/release`, { version });
    return (await made.settled(id)).mod!;
  };
  expect(await release("1.0.0")).toMatchObject({ release: null, problem: expect.stringContaining("license") });
  await made.ask(`projects/${id}/license`, { license: "MIT", holder: "Sam" });
  expect(await release("1.1.0")).toMatchObject({ release: null, problem: expect.stringContaining("CHANGELOG.md") });
  const { release: one, problem } = await release("1.0.0");
  expect(problem).toBe("");
  expect(one).toMatchObject({ full: "1.0.0+26.4.1", license: "MIT", old: false });
  for (const name of [one!.file, "CHANGELOG.md"])
    expect((await made.call(`/api/projects/${id}/released/${encodeURIComponent(name)}`)).status).toBe(200);
  // The Play tab offers that same file.
  expect((await made.settled(id)).mod!.shown!.sha512).toBe(one!.sha512);
  await made.ask(`projects/${id}/ask`, { text: "One more thing" });
  expect((await made.settled(id)).mod!.release!.old).toBe(true);
});

test("an upload needs a token, a tested release and the exact confirmation, and each store has its own result", async () => {
  const { id, release } = await made.released();
  const modrinth = { project: "AABBCCDD", name: "Fox Whistle" };
  const curseforge = { project: "123456", name: "Fox Whistle" };
  const send = (store: "modrinth" | "curseforge", target: typeof modrinth, more = {}) =>
    made.ask(`projects/${id}/store/${store}/send`, {
      ...target,
      confirm: confirmation(store, target.project, target.name, release),
      ...more,
    });

  expect((await send("modrinth", modrinth)).body.error).toContain("token in Settings");
  for (const store of ["modrinth", "curseforge"]) await made.ask("minecraft/token", { store, token: made.stores.token });
  expect((await send("modrinth", modrinth, { confirm: "yes", disclosed: true })).body.error).toContain("Confirm");
  expect((await send("modrinth", modrinth)).body.error).toContain("AI disclosures");
  expect((await send("modrinth", { ...modrinth, name: "Other" }, { disclosed: true })).body.error).toContain("changed since you looked");
  made.stores.project.status = "approved";
  expect((await send("modrinth", modrinth, { disclosed: true })).body.error).toContain("public");
  expect(made.stores.uploads).toEqual([]);

  made.stores.project.status = "unlisted";
  expect((await made.ask(`projects/${id}/store/modrinth/look`, { project: "fox-whistle" })).body).toMatchObject({
    id: "AABBCCDD",
    title: "Fox Whistle",
    refused: "",
  });
  expect((await send("modrinth", modrinth, { disclosed: true })).body.state).toBe("sent");
  made.stores.answer = "refuse";
  expect((await send("curseforge", curseforge)).body).toMatchObject({ state: "refused", reason: "Invalid file" });
  const uploads = () => made.settled(id).then(({ mod }) => Object.fromEntries(mod!.uploads.map((one) => [one.store, one.state])));
  expect(await uploads()).toEqual({ modrinth: "sent", curseforge: "refused" });

  // Only the refused one can be tried again.
  made.stores.answer = "ok";
  expect((await send("modrinth", modrinth, { disclosed: true })).body.error).toContain("already has this release");
  expect((await send("curseforge", curseforge)).body.state).toBe("sent");
  expect(await uploads()).toEqual({ modrinth: "sent", curseforge: "sent" });
  expect(made.stores.uploads.map(({ site }) => site)).toEqual(["modrinth", "curseforge"]);
  expect(made.stores.uploads[1]!.data.isMarkedForManualRelease).toBe(true);
  expect((await made.ask("state")).body.stores[id]).toEqual({ modrinth: "AABBCCDD", curseforge: { id: "123456", name: "Fox Whistle" } });
});

test("after a lost answer nothing is sent again by itself", async () => {
  const { id, release } = await made.released();
  await made.ask("minecraft/token", { store: "modrinth", token: made.stores.token });
  const send = (more = {}) =>
    made.ask(`projects/${id}/store/modrinth/send`, {
      project: "AABBCCDD",
      name: "Fox Whistle",
      confirm: confirmation("modrinth", "AABBCCDD", "Fox Whistle", release),
      disclosed: true,
      ...more,
    });
  made.stores.answer = "lose";
  expect((await send()).body.state).toBe("unknown");
  made.stores.answer = "ok";
  expect((await send()).body.error).toContain("may have arrived");
  expect(made.stores.uploads).toHaveLength(1);
  await made.ask(`projects/${id}/store/modrinth/find`, {});
  expect((await made.settled(id)).mod!.uploads).toMatchObject([{ state: "sent", version: "1.0.0+26.4.1", name: "Fox Whistle" }]);
});

test("a studio that stopped in the middle of an upload says the result is unknown", async () => {
  const { id, release } = await made.released();
  const path = join(root(id), ".studio/release.json");
  const record = core.readJson(path) as object;
  const about = { project: "1", name: "Fox", version: release.full, sha512: release.sha512, at: "2027-01-01T00:00:00Z" };
  core.writeJson(path, { ...record, uploads: { curseforge: { ...about, state: "sending", link: "https://example.org" } } });
  expect((await made.settled(id)).mod!.uploads).toMatchObject([{ store: "curseforge", state: "unknown", old: false }]);
});

test("tokens stay in the secret store, away from agents, builds, projects, settings and logs", async () => {
  const secret = "very-secret-token-987";
  const logs: string[] = [];
  const log = console.error;
  console.error = (...words) => void logs.push(words.join(" "));
  ends.push(() => {
    console.error = log;
  });
  for (const store of ["modrinth", "curseforge"]) await made.ask("minecraft/token", { store, token: secret });
  const seen: string[] = [];
  const look = () => void seen.push(JSON.stringify(process.env));
  made.workshop.gradle.before = look;
  made.agent.next = ({ root: folder }) => {
    look();
    edit(folder, "README.md", (text) => `${text}\nmore\n`);
  };
  const id = await made.mod();
  const wrong = await made.ask(`projects/${id}/store/modrinth/look`, { project: "fox-whistle" });
  expect(wrong.body.error).toContain("refused the token");
  const files = readdirSync(made.folder, { recursive: true })
    .map((name) => join(made.folder, String(name)))
    .filter((path) => existsSync(path) && statSync(path).isFile());
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((path) => readFileSync(path, "latin1").includes(secret))).toEqual([]);
  const shown = JSON.stringify([await made.ask("state"), await made.ask(`projects/${id}`), made.agent.prompts, seen, logs, wrong]);
  expect(shown).not.toContain(secret);
  expect((await made.ask("state")).body.minecraft.tokens).toEqual({ modrinth: true, curseforge: true });
  expect([...made.secrets.values.values()]).toEqual([secret, secret]);

  await made.ask("minecraft/forget", { store: "modrinth" });
  expect((await made.ask(`projects/${id}/store/modrinth/look`, { project: "fox-whistle" })).body.error).toContain("token in Settings");
  expect((await made.ask("state")).body.minecraft.tokens).toEqual({ modrinth: false, curseforge: true });
  expect([...made.secrets.values.keys()]).toEqual(["curseforge token"]);
});

test("a mod has no itch.io page, and a game has no store for mods", async () => {
  const id = await made.mod();
  expect((await made.ask(`projects/${id}/publish`, { target: "me/fox", version: "1", confirm: "me/fox@1" })).status).toBe(400);
  expect((await made.ask(`projects/${id}/page/edit`, { title: "x" })).status).toBe(400);
  const { studio } = made;
  const { root: game } = await core.createProject(
    join(made.folder, "Games"),
    { ...(await import("./setup.ts")).resources },
    { description: "a fox in a forest" },
  );
  const web = await studio.project(game.split("/").at(-1)!);
  expect((await made.ask(`projects/${web.id}/store/modrinth/look`, { project: "x" })).status).toBe(400);
  expect((await made.settled(web.id)).mod).toBeNull();
});
