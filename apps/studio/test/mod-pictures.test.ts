import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { RenderRequest } from "@studio/core";
import * as core from "@studio/core";
import { FakeProvider } from "../../../packages/core/test/fake-provider.ts";
import { PASSED_CLIENT } from "../../../packages/minecraft/test/stand-ins.ts";
import { modStudio } from "./mod-setup.ts";

const ends: (() => unknown)[] = [];
type Made = Awaited<ReturnType<typeof modStudio>>;
let made: Made;
const start = async (options: Parameters<typeof modStudio>[0] = {}) => {
  made = await modStudio(options);
  const mine = made;
  ends.push(
    () => mine.clean(),
    () => mine.stop(),
  );
  return mine;
};
beforeEach(() => start());
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const real = (name: string) => readFileSync(join(import.meta.dir, "../../../packages/core/test/pictures", `${name}.png`));
const root = (id: string) => join(made.folder, "Games", id);
const texture = (id: string, name: string, kind = "item") =>
  readFileSync(join(root(id), `src/main/resources/assets/fox_whistle/textures/${kind}/${name}.png`));
const LIST = [
  { id: "whistle", use: { kind: "item", name: "whistle" }, purpose: "The whistle", description: "A chunky wooden whistle" },
  { id: "gem", use: { kind: "item", name: "gem" }, purpose: "The gem", description: "A round red gem" },
  { id: "tile", use: { kind: "block", name: "tile" }, purpose: "The tile", description: "Mossy stone" },
];
const plan = (folder: string, list: object[] = LIST) => {
  mkdirSync(join(folder, "assets"), { recursive: true });
  writeFileSync(join(folder, "assets/plan.json"), JSON.stringify(list));
};

/** A mod with three planned pictures. Nothing is made without approval, and it asks for none by itself. */
async function mod(ask = true) {
  if (ask) await made.ask("limits", { repairs: 1, minutes: 5, askBeforeMaking: true });
  const scripted = made.agent.next;
  made.agent.next = async (run) => {
    plan(run.root);
    await scripted(run);
  };
  const id = await made.mod();
  made.agent.next = scripted;
  made.workshop.gradle.asked = [];
  return id;
}
const connect = () => made.ask("host", { address: "http://127.0.0.1:7860", networkIsPrivate: true });
const asset = async (id: string, name: string) => (await (await made.studio.project(id)).state()).assets.find((one) => one.id === name)!;
async function until<T>(what: string, look: () => Promise<T> | T): Promise<T> {
  for (const end = Date.now() + 20000; Date.now() < end; await Bun.sleep(25)) {
    const found = await look();
    if (found) return found;
  }
  throw new Error(`Never saw ${what}`);
}
const own = async (id: string, name: string, data: Uint8Array, license = "I made it") => {
  const sent = await fetch(
    `http://127.0.0.1:${made.server.port}/api/projects/${id}/upload?${new URLSearchParams({ id: name, name: "mine.png", license })}`,
    { method: "POST", body: new Uint8Array(data), headers: { "x-studio-token": made.server.token } },
  );
  return { status: sent.status, body: (await sent.json()) as { error?: string } };
};
const games = () => made.workshop.gradle.asked.filter((one) => one.includes("testFileInGame")).length;
/** Holds the next tests in the game until the returned function is called. */
function hold() {
  let go = () => {};
  const gate = new Promise<void>((done) => (go = done));
  made.workshop.gradle.before = async (_, tasks) => {
    if (tasks.includes("testFileOnServer")) await gate;
  };
  ends.push(() => go());
  return () => {
    made.workshop.gradle.before = () => {};
    go();
  };
}
const fail = (broken = true) => {
  made.workshop.gradle.client = broken ? { code: 1, log: "client failed! The world is gone" } : { code: 0, log: PASSED_CLIENT };
};
const inMod = (id: string, name: string, n: number) =>
  until(`${name} version ${n} in the mod`, async () => {
    const one = await asset(id, name);
    return one.current === n && !one.trial;
  });

test("a new mod passes with stand-ins, and its pictures wait for the user", async () => {
  const id = await mod();
  const state = await made.settled(id);
  expect(state.assets.map((one) => [one.id, one.current, one.trial, one.use!.size])).toEqual([
    ["whistle", 0, null, 16],
    ["gem", 0, null, 16],
    ["tile", 0, null, 16],
  ]);
  expect(texture(id, "whistle")).toEqual(Buffer.from(core.standIn("whistle", 16)));
  expect(made.provider.submits).toBe(0);
});

test("a picture that arrives is tested, used, and shown with new pictures from the game", async () => {
  const id = await mod();
  await connect();
  made.provider.file = () => real("fox");
  const before = (await made.settled(id)).checkpoints.length;
  const release = hold();
  expect((await made.ask(`projects/${id}/generate`, { ids: ["whistle"] })).status).toBe(200);
  await until("the test", async () => (await asset(id, "whistle")).trial?.testing);
  // In the mod only for the test, which the page says.
  expect((await asset(id, "whistle")).trial).toMatchObject({ version: 1, state: "waiting" });
  release();
  await inMod(id, "whistle", 1);
  const state = await made.settled(id);
  expect(state.messages.at(-1)!.text).toBe("whistle is in the mod.");
  expect(state.checkpoints.length).toBeGreaterThan(before);
  expect(state.checkpoints[0]).toMatchObject({ label: "New picture: whistle", passed: true });
  expect(Date.parse(state.mod!.shown!.made)).toBeGreaterThan(Date.now() - 20000);
  const [version] = (await asset(id, "whistle")).versions;
  expect(texture(id, "whistle")).toEqual(readFileSync(join(root(id), version!.pixel!.file)));
  for (const [path, file] of [
    ["1", version!.file],
    ["1/pixel", version!.pixel!.file],
  ] as const)
    expect(Buffer.from(await (await made.call(`/api/projects/${id}/file/whistle/${path}`)).bytes())).toEqual(
      readFileSync(join(root(id), file)),
    );
  expect((await made.call(`/api/projects/${id}/file/whistle/2/pixel`)).status).toBe(404);
  const { request } = [...made.provider.jobs.values()][0]!;
  expect(request.prompt).toContain("Minecraft mod");
}, 30000);

test("three pictures need one run, and one that comes during it gets the next", async () => {
  const id = await mod();
  const release = hold();
  // The first starts a run at once. The others arrive while it goes on.
  await own(id, "whistle", real("fox"));
  await until("the first test", async () => (await asset(id, "whistle")).trial?.testing);
  expect((await own(id, "gem", real("bush"))).status).toBe(200);
  expect((await own(id, "tile", real("bush"))).status).toBe(200);
  expect((await own(id, "whistle", real("hammer"))).status).toBe(200);
  expect((await asset(id, "gem")).trial).toMatchObject({ state: "waiting", testing: false });
  expect((await asset(id, "whistle")).trial).toMatchObject({ version: 2, testing: false });
  release();
  await inMod(id, "whistle", 2);
  await inMod(id, "gem", 1);
  await inMod(id, "tile", 1);
  expect(games()).toBe(2);
  const texts = (await made.settled(id)).messages.map((one) => one.text);
  expect(texts).toContain("whistle is in the mod.");
  expect(texts.at(-1)).toContain("are in the mod.");
}, 30000);

test("when a run fails none of its pictures stays, and each can be tried by itself", async () => {
  const id = await mod();
  const release = hold();
  await own(id, "tile", real("bush"));
  await until("a test", async () => (await asset(id, "tile")).trial?.testing);
  await own(id, "whistle", real("fox"));
  await own(id, "gem", real("bush"));
  release();
  await inMod(id, "tile", 1);
  fail();
  await until("the failure", async () => (await asset(id, "gem")).trial?.state === "failed");
  const state = await made.settled(id);
  expect(state.assets.map((one) => [one.id, one.current, one.versions.length])).toEqual([
    ["whistle", 0, 1],
    ["gem", 0, 1],
    ["tile", 1, 1],
  ]);
  expect(texture(id, "whistle")).toEqual(Buffer.from(core.standIn("whistle", 16)));
  expect(state.messages.at(-1)).toMatchObject({ from: "problem", text: expect.stringContaining("The world is gone") });
  expect(state.assets[0]!.trial!.why).toContain("The world is gone");
  // A failed one waits for the user, not for the clock.
  const runs = games();
  await (await made.studio.project(id)).tick();
  expect((await made.settled(id)).work).toBeNull();
  expect(games()).toBe(runs);
  fail(false);
  await made.ask(`projects/${id}/use`, { id: "gem", version: 1 });
  await inMod(id, "gem", 1);
  expect(await asset(id, "whistle")).toMatchObject({ current: 0, trial: { state: "failed" } });
}, 30000);

test("a stopped test puts back what was there", async () => {
  const id = await mod();
  const release = hold();
  await own(id, "whistle", real("fox"));
  await until("the test", async () => (await asset(id, "whistle")).trial?.testing);
  await made.ask(`projects/${id}/stop`, {});
  release();
  await until("the end", async () => (await asset(id, "whistle")).trial?.state === "failed");
  const state = await made.settled(id);
  expect(state.messages.at(-1)).toMatchObject({ from: "studio", text: "Stopped. The mod still has the pictures it had." });
  expect(state.assets[0]).toMatchObject({ current: 0, trial: { why: "You stopped its test." } });
}, 30000);

test("a picture waits for the agent's work, and the agent can't touch the pictures", async () => {
  const id = await mod();
  await connect();
  made.provider.file = () => real("fox");
  let finish = () => {};
  const scripted = made.agent.next;
  made.agent.next = async (run) => {
    await new Promise<void>((done) => (finish = done));
    await scripted(run);
  };
  ends.push(() => finish());
  await made.ask(`projects/${id}/ask`, { text: "Louder" });
  await until("the agent", async () => (await (await made.studio.project(id)).state()).work);
  await made.ask(`projects/${id}/generate`, { ids: ["whistle"] });
  await until("the finished job", async () => (await asset(id, "whistle")).job?.finished);
  expect((await asset(id, "whistle")).versions).toEqual([]);
  expect((await own(id, "gem", real("bush"))).body.error).toContain("being changed right now");
  finish();
  await inMod(id, "whistle", 1);

  made.agent.next = ({ root: folder }) =>
    writeFileSync(join(folder, "src/main/resources/assets/fox_whistle/textures/item/whistle.png"), real("bush"));
  const small = texture(id, "whistle");
  await made.ask(`projects/${id}/ask`, { text: "Draw it yourself" });
  expect((await made.settled(id)).messages.at(-1)!.text).toContain("textures/item/whistle.png, which only Game Studio may change");
  expect(texture(id, "whistle")).toEqual(small);
}, 40000);

test("a studio that stops in the middle of a test starts it again, without a word about a lost change", async () => {
  const id = await mod();
  hold();
  await own(id, "whistle", real("fox"));
  await until("the test", async () => (await asset(id, "whistle")).trial?.testing);
  expect(texture(id, "whistle")).not.toEqual(Buffer.from(core.standIn("whistle", 16)));
  // What a killed studio leaves behind, in a copy that the first studio can't touch.
  const { folder } = made;
  const copy = `${folder}-again`;
  Bun.spawnSync(["cp", "-R", folder, copy]);
  const second = await start({ folder: copy });
  const release = hold();
  // Opened by itself, because a picture waits.
  await until("the second test", async () => second.studio.busy().length);
  const project = await second.studio.project(id);
  await until("the test", async () => (await project.state()).assets[0]!.trial?.testing);
  release();
  await inMod(id, "whistle", 1);
  expect((await project.state()).messages.some((one) => one.text.includes("The studio closed"))).toBe(false);
}, 40000);

test("a picture that can't be read is held back, and only a new one contacts the maker", async () => {
  const id = await mod();
  await connect();
  made.provider.file = (request: RenderRequest) => real(request.asset?.note ? "fox" : "bow");
  await made.ask(`projects/${id}/generate`, { ids: ["whistle", "gem", "tile"].slice(0, 2) });
  await until(
    "both held",
    async () => (await asset(id, "whistle")).trial?.state === "held" && (await asset(id, "gem")).trial?.state === "held",
  );
  expect((await asset(id, "whistle")).trial!.why).toContain("Too little of it is left at 16×16");
  expect(await asset(id, "whistle")).toMatchObject({ current: 0 });
  expect((await made.settled(id)).messages.at(-1)!.text).toContain("Decide on the Assets tab");
  expect([games(), made.provider.submits]).toEqual([0, 2]);

  // A bow is thin at 32×32 too, so that is held back as well, and costs nothing.
  await made.ask(`projects/${id}/size`, { id: "whistle", version: 1, size: 32 });
  expect(await asset(id, "whistle")).toMatchObject({ trial: { version: 2, state: "held" }, current: 0 });
  await made.ask(`projects/${id}/use`, { id: "whistle", version: 2, anyway: true });
  await inMod(id, "whistle", 2);
  expect(core.inspect(texture(id, "whistle")).width).toBe(32);
  expect(made.provider.submits).toBe(2);

  await made.ask(`projects/${id}/generate`, { ids: ["gem"], note: "thicker" });
  await inMod(id, "gem", 2);
  expect(made.provider.submits).toBe(3);
}, 30000);

test("sizes, earlier versions and the stand-in are free, tested, and go back when they fail", async () => {
  const id = await mod();
  await own(id, "whistle", real("fox"));
  await inMod(id, "whistle", 1);
  await made.ask(`projects/${id}/size`, { id: "whistle", size: 32 });
  await inMod(id, "whistle", 2);
  expect(await asset(id, "whistle")).toMatchObject({ use: { size: 32 }, versions: [{}, { provenance: { source: "user" } }] });
  await made.ask(`projects/${id}/use`, { id: "whistle", version: 1 });
  await inMod(id, "whistle", 1);
  expect((await asset(id, "whistle")).use!.size).toBe(16);
  fail();
  await made.ask(`projects/${id}/use`, { id: "whistle", version: 2 });
  await until("the failure", async () => (await asset(id, "whistle")).trial?.state === "failed");
  expect(await asset(id, "whistle")).toMatchObject({ current: 1, use: { size: 16 } });
  fail(false);
  await made.ask(`projects/${id}/use`, { id: "whistle", version: 0 });
  await inMod(id, "whistle", 0);
  // A picture that isn't made yet only gets its size.
  await made.ask(`projects/${id}/size`, { id: "gem", size: 32 });
  expect(core.inspect(texture(id, "gem")).width).toBe(32);
  expect((await made.ask(`projects/${id}/size`, { id: "gem", size: 64 })).status).toBe(400);
}, 30000);

test("the user's own picture needs a license, and pixel art goes in unchanged", async () => {
  const id = await mod();
  expect((await own(id, "whistle", real("fox"), "")).body.error).toContain("license");
  expect((await own(id, "whistle", Buffer.from("no picture"))).status).toBe(400);
  const small = Buffer.from(core.standIn("something else", 16));
  await own(id, "whistle", small, "CC0");
  await inMod(id, "whistle", 1);
  expect(texture(id, "whistle")).toEqual(small);
  expect((await asset(id, "whistle")).versions[0]!.provenance).toMatchObject({
    source: "user",
    license: "CC0",
    originalName: "mine.png",
    models: [],
  });
});

test("descriptions can be edited, nothing can be added by hand, and a used picture can't be removed", async () => {
  const id = await mod();
  const edited = { id: "gem", type: "texture", purpose: "The gem", description: "A square green gem" };
  expect((await made.ask(`projects/${id}/plan`, edited)).status).toBe(200);
  expect(await asset(id, "gem")).toMatchObject({ description: "A square green gem", use: { name: "gem" } });
  expect((await made.ask(`projects/${id}/plan`, { ...edited, id: "crown" })).body.error).toContain("Ask in the chat");
  const model = join(root(id), "src/main/resources/assets/fox_whistle/models/item/gem.json");
  mkdirSync(dirname(model), { recursive: true });
  writeFileSync(model, JSON.stringify({ parent: "minecraft:item/generated", textures: { layer0: "fox_whistle:item/gem" } }));
  expect((await made.ask(`projects/${id}/remove`, { id: "gem" })).body.error).toContain("still uses gem, in gem.json");
  rmSync(model);
  expect((await made.ask(`projects/${id}/remove`, { id: "gem" })).status).toBe(200);
  expect(existsSync(join(root(id), "src/main/resources/assets/fox_whistle/textures/item/gem.png"))).toBe(false);
  // The next request doesn't bring it back.
  await made.ask(`projects/${id}/ask`, { text: "Louder" });
  expect((await made.settled(id)).assets.map((one) => one.id)).toEqual(["whistle", "tile"]);
  for (const action of ["style", "intent", "publish", "page"])
    expect((await made.ask(`projects/${id}/${action}`, {})).body.error).toContain("for web games");
});

test("a running job can be cancelled", async () => {
  const id = await mod();
  await connect();
  made.provider.steps = 1000;
  await made.ask(`projects/${id}/generate`, { ids: ["whistle"] });
  const job = await until("the job", async () => (await asset(id, "whistle")).job);
  await made.ask(`projects/${id}/cancel`, { job: job!.id });
  expect((await asset(id, "whistle")).job!.state).toBe("cancelled");
});

test("a paid maker gets nothing before the user approves, and a free one starts by itself", async () => {
  const paid = Object.assign(new FakeProvider(), { paid: true });
  await start({ connect: () => paid });
  await connect();
  const id = await mod(false);
  await (await made.studio.project(id)).tick();
  expect(paid.submits).toBe(0);
  paid.file = () => real("fox");
  await made.ask(`projects/${id}/generate`, { ids: ["whistle"] });
  await inMod(id, "whistle", 1);
  expect(paid.submits).toBe(1);

  await start();
  await connect();
  made.provider.file = () => real("bush");
  const other = await mod(false);
  for (const { id: name } of LIST) await inMod(other, name, 1);
  expect(made.provider.submits).toBe(3);
}, 40000);

test("without a maker the mod keeps its stand-ins and says why", async () => {
  const id = await mod();
  expect((await made.ask(`projects/${id}/generate`, { ids: ["whistle"] })).body.error).toContain("Nothing is connected");
  expect((await made.ask("state")).body.makes).toEqual([]);
  await own(id, "whistle", real("fox"));
  await inMod(id, "whistle", 1);
});
