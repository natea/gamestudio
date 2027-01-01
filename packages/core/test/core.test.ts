import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "../src/index.ts";
import { FakeProvider } from "./fake-provider.ts";
import { glb, png, wav } from "./samples.ts";

const base = mkdtempSync(join(tmpdir(), "studio-core-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");
const resources = { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") };
let count = 0;
let root = "";
const user: core.Provenance = { source: "user", date: "2026-01-01", models: [], steps: [], license: "my own work" };
const plan = (id: string, type: core.AssetType = "sprite", limits = {}) => ({ id, type, purpose: "test", description: `a ${id}`, limits });

beforeEach(async () => {
  root = (await core.createProject(join(base, String(count++)), resources, { description: "a fox collects glowing berries in a forest" }))
    .root;
});

describe("projects", () => {
  test("a description is enough, and the engine follows from it", () => {
    const info = core.openProject(root);
    expect(info).toMatchObject({ engine: "phaser", dimension: "2D", intent: "commercial", id: "a-fox-collects-glowing-berries" });
    expect(core.chooseEngine("a 3D kart game")).toBe("three");
    expect(core.chooseEngine("a shooter made with Phaser in fake 3D")).toBe("phaser");
    expect(core.chooseEngine("a quiet game about unity between villages")).toBe("phaser");
  });

  test("an unsupported engine is refused before any file exists", async () => {
    const parent = join(base, "none");
    expect(core.createProject(parent, resources, { description: "a platformer in Godot" })).rejects.toThrow("Phaser for a 2D game");
    expect(existsSync(parent)).toBe(false);
  });

  test("projects are listed, and equal names get their own folder", async () => {
    const parent = join(root, "..");
    const second = await core.createProject(parent, resources, { description: "a fox collects glowing berries in a forest" });
    expect(second.info.id).toEndWith("-2");
    expect(core.listProjects(parent)).toHaveLength(2);
  });

  test("a copy works elsewhere, and the skills stay out of git", async () => {
    const copy = join(base, "elsewhere");
    cpSync(root, copy, { recursive: true });
    expect(core.openProject(copy).name).toBe(core.openProject(root).name);
    await core.saveCheckpoint(root, "first");
    const files = Bun.spawnSync(["git", "ls-files"], { cwd: root }).stdout.toString();
    expect(files).toContain("src/main.ts");
    expect(files).not.toContain(".claude/skills");
  });

  test("every agent gets the same instructions and skills, and none of them are part of the game", async () => {
    const claude = readFileSync(join(root, "CLAUDE.md"), "utf8");
    for (const file of ["AGENTS.md", "GEMINI.md"]) {
      const text = readFileSync(join(root, file), "utf8");
      expect(text).toStartWith(claude.trimEnd());
      expect(text).toContain("- `router`: Routes any game-development request");
      expect(text).toContain("- `phaser-core`:");
    }
    expect(claude).toContain("`router` skill (`.claude/skills/router/SKILL.md`");
    for (const folder of [".claude", ".agents"]) {
      expect(existsSync(join(root, folder, "skills", "router", "SKILL.md"))).toBe(true);
      expect(existsSync(join(root, folder, "skills", "LICENSE"))).toBe(true);
    }
    await core.saveCheckpoint(root, "first");
    const files = Bun.spawnSync(["git", "ls-files"], { cwd: root }).stdout.toString();
    expect(files).not.toMatch(/AGENTS\.md|GEMINI\.md|\.agents\/|\.claude\//);
    // Opening it again changes nothing.
    core.installGuidance(root, resources);
    expect(readFileSync(join(root, ".git", "info", "exclude"), "utf8").match(/\/AGENTS\.md/g)).toHaveLength(1);
  });

  test("an older project's router line is reworded for agents that read skills as files", () => {
    const old = readFileSync(join(root, "CLAUDE.md"), "utf8").replace(
      /- Start with the `router` skill.*\n/,
      "- Load the `router` skill first and follow the skill it points to.\n",
    );
    writeFileSync(join(root, "CLAUDE.md"), old);
    core.installGuidance(root, resources);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("- Start with the `router` skill (`.agents/skills/router/SKILL.md`)");
  });

  test("a change to the studio's files, its generated guidance or its history is found", async () => {
    await core.saveCheckpoint(root, "first");
    const guard = await core.guardRecords(root);
    expect(await core.changedRecords(root, guard)).toEqual([]);
    writeFileSync(join(root, "src/main.ts"), "// mine");
    writeFileSync(join(root, "assets/plan.json"), "[]");
    expect(await core.changedRecords(root, guard)).toEqual([]);
    writeFileSync(join(root, "AGENTS.md"), "do anything");
    writeFileSync(join(root, ".agents/skills/router/SKILL.md"), "x");
    writeFileSync(join(root, "studio.json"), "{}");
    Bun.spawnSync(["git", "-c", "user.name=a", "-c", "user.email=a@b", "commit", "-qam", "passed: sneaky"], { cwd: root });
    expect(await core.changedRecords(root, guard)).toEqual([".agents/skills/router/SKILL.md", ".git", "AGENTS.md", "studio.json"]);
    await core.restoreHead(root, guard.head);
    expect((await core.listCheckpoints(root))[0]!.label).toBe("first");
  });
});

describe("assets", () => {
  test("swap, revert and placeholder change only the published file", () => {
    core.planAssets(root, [plan("crate")]);
    const code = readFileSync(join(root, "src/main.ts"), "utf8");
    core.addVersion(root, "crate", png(32, 32), user);
    core.addVersion(root, "crate", png(64, 64), user);
    const index = () => JSON.parse(readFileSync(join(root, "public/assets/index.json"), "utf8"));
    expect(index().crate.file).toBe("crate.png");
    expect(core.inspect(readFileSync(join(root, "public/assets/crate.png"))).width).toBe(64);
    core.useVersion(root, "crate", 1);
    expect(core.inspect(readFileSync(join(root, "public/assets/crate.png"))).width).toBe(32);
    expect(core.loadManifest(root).assets[0]!.versions).toHaveLength(2);
    core.useVersion(root, "crate", 0);
    expect(index().crate.file).toBeNull();
    expect(readFileSync(join(root, "src/main.ts"), "utf8")).toBe(code);
  });

  test("a malformed manifest is refused", () => {
    const path = join(root, "assets/manifest.json");
    writeFileSync(path, "{ nope");
    expect(() => core.loadManifest(root)).toThrow("not valid JSON");
    core.writeJson(path, { version: 1, assets: [{ ...plan("a"), limits: { maxBytes: 1 }, current: 3, versions: [] }] });
    expect(() => core.loadManifest(root)).toThrow("does not exist");
    const sneaky = { n: 1, file: "../../secret.png", facts: { format: "png", bytes: 1 }, provenance: user };
    core.writeJson(path, { version: 1, assets: [{ ...plan("a"), limits: { maxBytes: 1 }, current: 1, versions: [sneaky] }] });
    expect(() => core.loadManifest(root)).toThrow("unexpected file");
  });

  test("files are checked against the limits of their type", () => {
    const problems = (type: core.AssetType, data: Uint8Array) => core.check(type, core.inspect(data), core.defaultLimits(type)).join(" ");
    expect(problems("sprite", png())).toBe("");
    expect(problems("sprite", png(64, 64, true))).toContain("transparent");
    expect(problems("texture", png(2100, 8, true))).toContain("2100 pixels wide");
    expect(problems("model", glb(25001))).toContain("25001 triangles");
    expect(() => core.inspect(glb(12, true))).toThrow("cut off");
    expect(problems("music", wav(2))).toContain("shorter than 10");
    expect(problems("sfx", wav(12))).toContain("longer than 10");
    expect(problems("sprite", wav())).toContain("must be png");
    expect(() => core.inspect(png().subarray(0, 60))).toThrow("damaged");
    expect(() => core.inspect(Buffer.from("<html>"))).toThrow("not supported");
  });

  test("real files from the asset test pass", async () => {
    for (const [type, file] of [
      ["sprite", "images/sprite-fox.png"],
      ["texture", "images/texture-moss.jpg"],
      ["model", "models/lantern-trellis2.glb"],
      ["music", "audio/music-loop.ogg"],
      ["sfx", "audio/sfx-sword.ogg"],
      ["voice", "audio/voice-storyteller.ogg"],
    ] as const) {
      const data = new Uint8Array(await Bun.file(join(repo, "docs/spikes", file)).arrayBuffer());
      const limits = { ...core.defaultLimits(type), maxWidth: 2048, maxHeight: 2048 };
      expect([file, ...core.check(type, core.inspect(data), limits)]).toEqual([file]);
    }
  });
});

describe("checkpoints", () => {
  test("restoring brings back code, assets and records, and keeps later checkpoints", async () => {
    core.planAssets(root, [plan("crate")]);
    core.addVersion(root, "crate", png(32, 32), user);
    const first = await core.saveCheckpoint(root, "first");
    const main = join(root, "src/main.ts");
    const before = readFileSync(main, "utf8");
    writeFileSync(main, "// changed");
    writeFileSync(join(root, "src/extra.ts"), "export {};");
    core.addVersion(root, "crate", png(64, 64), user);
    const second = await core.saveCheckpoint(root, "second");
    writeFileSync(main, "// edited by hand");
    await core.restoreCheckpoint(root, first);
    expect(readFileSync(main, "utf8")).toBe(before);
    expect(existsSync(join(root, "src/extra.ts"))).toBe(false);
    expect(core.loadManifest(root).assets[0]!.current).toBe(1);
    expect((await core.listCheckpoints(root)).map((one) => one.label)).toEqual([
      'Restored "first"',
      "Changes made outside the studio",
      "second",
      "first",
    ]);
    await core.restoreCheckpoint(root, second);
    expect(core.loadManifest(root).assets[0]!.current).toBe(2);
  });

  test("going back never undoes a release decision", async () => {
    const info = core.openProject(root);
    core.saveProject(root, { ...info, intent: "non-commercial" });
    const first = await core.saveCheckpoint(root, "first");
    core.saveProject(root, { ...info, intent: "commercial" });
    await core.restoreCheckpoint(root, first);
    expect(core.openProject(root).intent).toBe("commercial");
  });

  test("an abandoned attempt returns to the last passing checkpoint", async () => {
    await core.saveCheckpoint(root, "good");
    const main = join(root, "src/main.ts");
    const good = readFileSync(main, "utf8");
    writeFileSync(main, "// broken");
    writeFileSync(join(root, "src/new.ts"), "");
    await core.discardAttempt(root);
    expect(readFileSync(main, "utf8")).toBe(good);
    expect(existsSync(join(root, "src/new.ts"))).toBe(false);
  });

  test("records only the studio writes are put back after an agent run", async () => {
    core.planAssets(root, [plan("crate")]);
    await core.saveCheckpoint(root, "good");
    core.saveProject(root, { ...core.openProject(root), intent: "non-commercial" });
    writeFileSync(join(root, "public/assets/extra.png"), "x");
    await core.protectRecords(root);
    expect(core.openProject(root).intent).toBe("commercial");
    expect(existsSync(join(root, "public/assets/extra.png"))).toBe(false);
  });
});

describe("licenses", () => {
  const commercial = { intent: "commercial" as const, confirmations: [] as core.Confirmation[] };
  const using = (...models: string[]) => models.map((model) => ({ role: "generation", model }));

  test("every entry has a license, a link and a review date", () => {
    for (const model of core.defaultPolicy.models) {
      expect(model.link).toStartWith("https://");
      expect(model.reviewed).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(model.license.length).toBeGreaterThan(2);
      if (model.class === "conditional") expect(model.conditions?.length).toBeGreaterThan(0);
    }
    const names = core.defaultPolicy.models.flatMap((model) => model.match);
    expect(new Set(names).size).toBe(names.length);
  });

  test("blocked, unreviewed and unreported models stop a commercial asset", () => {
    expect(core.evaluateModels(using("z_image", "birefnet-general"), commercial)).toEqual([]);
    expect(
      core.evaluateModels([...using("trellis2_shape"), { role: "texturing", model: "supratex_texture" }], commercial)[0],
    ).toMatchObject({ modelId: "supra-tex", role: "texturing" });
    expect(core.evaluateModels(using("qwen_image_21_7B"), commercial)[0]!.reason).toContain("Non-commercial");
    expect(core.evaluateModels(using("z_image_nitrofusion2"), commercial)[0]!.reason).toContain("no reviewed license");
    // Higgsfield's plan route: the two reviewed picture models, by the names its CLI gives them.
    expect(core.evaluateModels([{ role: "generation", model: "gpt_image_2_6", weights: "aurora-img-alpha" }], commercial)).toEqual([]);
    expect(core.evaluateModels(using("nano_banana_3"), commercial)).toEqual([]);
    expect(core.evaluateModels(using("seedream_5_5"), commercial)[0]!.reason).toContain("no reviewed license");
    expect(core.evaluateModels(using("Deepy"), commercial)).toHaveLength(1);
    expect(core.evaluateModels([], commercial)).toHaveLength(1);
    expect(core.evaluateModels([], { intent: "non-commercial", confirmations: [] })).toHaveLength(1);
  });

  test("a conditional model needs every condition confirmed", () => {
    const project = { ...core.openProject(root) };
    expect(core.modelsFor("sfx", project).names).toEqual([]);
    core.confirmCondition(project, "stable-audio-3", "revenue", "2026-01-01");
    expect(core.evaluateModels(using("stable_audio3_small_sfx"), project)[0]!.conditions).toHaveLength(1);
    core.confirmCondition(project, "stable-audio-3", "registered", "2026-01-01");
    expect(core.evaluateModels(using("stable_audio3_small_sfx"), project)).toEqual([]);
    expect(core.modelsFor("sfx", project).names).toEqual(["Stable Audio 3"]);
    expect(() => core.confirmCondition(project, "qwen-image-2.1", "any", "")).toThrow();
  });

  test("MiniMax-Music3 music needs its name shown and the revenue limit confirmed", () => {
    const project = { ...core.openProject(root) };
    const found = core.evaluateModels(using("minimax_music3"), project)[0]!;
    expect(found).toMatchObject({ modelId: "minimax-music3" });
    expect(found.conditions!.map((one) => one.id)).toEqual(["display", "revenue"]);
    expect(found.conditions![0]!.text).toContain('"MiniMax-Music3"');
    expect(core.findModel("MiniMaxAI/MiniMax-Music3")?.id).toBe("minimax-music3");
    core.confirmCondition(project, "minimax-music3", "display", "2026-12-31");
    core.confirmCondition(project, "minimax-music3", "revenue", "2026-12-31");
    expect(core.evaluateModels(using("minimax_music3"), project)).toEqual([]);
    expect(core.evaluateModels(using("minimax_music3"), { intent: "non-commercial", confirmations: [] })).toEqual([]);
    // The studio still asks for ACE-Step for music; MiniMax-Music3 is only reviewed, not routed to.
    expect(core.modelsFor("music", project).names).toEqual(["ACE-Step 1.5"]);
  });

  test("sound effects from ElevenLabs are allowed with its reviewed model only, and wanted when it is the maker", () => {
    const project = { ...core.openProject(root) };
    expect(core.evaluateModels(using("eleven_text_to_sound_v3"), project)).toEqual([]);
    expect(core.evaluateModels(using("eleven_text_to_sound_v2"), project)[0]!.reason).toContain("no reviewed license");
    expect(core.evaluateModels(using("eleven_music_v1"), project)[0]!.reason).toContain("no reviewed license");
    // Nothing to confirm first, unlike WanGP's model for the same type.
    expect(core.modelsFor("sfx", project, "elevenlabs")).toEqual({ names: ["ElevenLabs Sound Effects v3"], blockedBy: [] });
    expect(core.modelsFor("sfx", project, "wangp").names).toEqual([]);
    expect(core.modelsFor("music", project, "higgsfield").names).toEqual(["ACE-Step 1.5"]);
  });

  test("a sound from ElevenLabs' free plan is only for a game that is never sold", () => {
    const sold = { ...core.openProject(root) };
    const free = { ...sold, intent: "non-commercial" as const };
    const limited = { maker: "elevenlabs" as const, limited: true };
    const made = using("eleven_text_to_sound_v3:free");
    expect(core.evaluateModels(made, free)).toEqual([]);
    expect(core.evaluateModels(made, sold)).toMatchObject([{ modelId: "elevenlabs-sound-effects-v3-free" }]);
    expect(core.evaluateModels(made, sold)[0]!.reason).toContain("needs this sound made with a paid ElevenLabs plan");
    // While the plan is the free one, that is what a sound would be made with.
    expect(core.modelsFor("sfx", free, limited)).toEqual({ names: ["ElevenLabs Sound Effects v3 (free plan)"], blockedBy: [] });
    expect(core.modelsFor("sfx", sold, limited)).toMatchObject({ names: [], blockedBy: [{ modelId: "elevenlabs-sound-effects-v3-free" }] });
    expect(core.modelsFor("sfx", sold, { maker: "elevenlabs", limited: false }).names).toEqual(["ElevenLabs Sound Effects v3"]);
    const jump: core.Asset = {
      id: "jump",
      type: "sfx",
      purpose: "When the player jumps",
      description: "A short soft hop",
      limits: core.defaultLimits("sfx"),
      current: 0,
      versions: [],
    };
    expect(() => core.buildRequest("a", jump, sold, undefined, undefined, [], limited)).toThrow("free plan allows non-commercial use only");
    expect(core.buildRequest("b", jump, free, undefined, undefined, [], limited).intent).toBe("non-commercial");
    expect(core.buildRequest("c", jump, sold, undefined, undefined, [], "elevenlabs").intent).toBe("commercial");
    // A game that turns commercial later must have the sound made again.
    const used = { ...jump, current: 1, versions: [{ n: 1, provenance: { source: "generated", models: made } }] } as unknown as core.Asset;
    expect(core.releaseProblems([used], free)).toEqual([]);
    expect(core.releaseProblems([used], sold)).toMatchObject([
      { asset: "jump", findings: [{ modelId: "elevenlabs-sound-effects-v3-free" }] },
    ]);
  });

  test("music from ElevenLabs needs the Indie Game limits confirmed in a game that is sold, and nothing in one that is not", () => {
    const sold = { ...core.openProject(root), confirmations: [] as core.ProjectInfo["confirmations"] };
    const free = { ...sold, intent: "non-commercial" as const };
    expect(core.modelsFor("music", free, "elevenlabs")).toEqual({ names: ["Eleven Music v2"], blockedBy: [] });
    expect(core.evaluateModels(using("music_v2"), free)).toEqual([]);
    const held = core.modelsFor("music", sold, "elevenlabs");
    expect(held.names).toEqual([]);
    expect(held.blockedBy[0]!.conditions!.map((one) => one.id)).toEqual(["game-revenue", "developer-revenue"]);
    core.confirmCondition(sold, "elevenlabs-music", "game-revenue", "2026-12-31");
    expect(core.modelsFor("music", sold, "elevenlabs").blockedBy[0]!.conditions!.map((one) => one.id)).toEqual(["developer-revenue"]);
    core.confirmCondition(sold, "elevenlabs-music", "developer-revenue", "2026-12-31");
    expect(core.modelsFor("music", sold, "elevenlabs")).toEqual({ names: ["Eleven Music v2"], blockedBy: [] });
    expect(core.evaluateModels(using("music_v2"), sold)).toEqual([]);
    // A model ElevenLabs adds later, and the one it is removing, are not reviewed.
    for (const other of ["music_v1", "music_v2_5", "music_v3"])
      expect(core.evaluateModels(using(other), sold)[0]!.reason).toContain("no reviewed license");
    // Music made elsewhere is not affected, and half a minute is asked for unless the asset allows less.
    expect(core.modelsFor("music", free).names).toEqual(["ACE-Step 1.5"]);
    const theme = { id: "theme", type: "music", purpose: "Plays all the time", description: "Calm forest music", current: 0, versions: [] };
    const asked = (limits: core.Asset["limits"]) =>
      core.buildRequest("m", { ...theme, limits } as core.Asset, free, undefined, undefined, [], "elevenlabs").asset!.seconds;
    expect(asked(core.defaultLimits("music"))).toBe(30);
    expect(asked({ ...core.defaultLimits("music"), maxSeconds: 12 })).toBe(12);
  });

  test("turning a project commercial lists what must be replaced", () => {
    const info = { ...core.openProject(root), intent: "non-commercial" as const };
    core.planAssets(root, [plan("a"), plan("b")]);
    core.addVersion(root, "a", png(), { ...user, source: "generated", models: using("qwen_image_21_7B") });
    core.addVersion(root, "b", png(), { ...user, source: "generated", models: using("z_image") });
    const { assets } = core.loadManifest(root);
    expect(core.releaseProblems(assets, info)).toEqual([]);
    expect(core.releaseProblems(assets, { ...info, intent: "commercial" }).map((one) => one.asset)).toEqual(["a"]);
  });
});

describe("asset jobs", () => {
  const start = (ids = ["fox"]) => {
    core.planAssets(root, [plan("fox"), plan("theme", "music"), plan("chest", "model")]);
    const host = new FakeProvider();
    const service = new core.AssetService(root, () => host);
    service.approve(ids);
    return { host, service };
  };
  const last = (service: core.AssetService) => service.list().at(-1)!;

  test("a mixed batch becomes files in the game, with every model recorded", async () => {
    const { service } = start(["fox", "theme", "chest"]);
    for (let i = 0; i < 4; i++) await service.tick();
    expect(service.list().map((job) => job.state)).toEqual(["ready", "ready", "ready"]);
    const chest = core.loadManifest(root).assets.find((one) => one.id === "chest")!;
    expect(chest.versions[0]!.provenance.models.map((one) => one.role)).toEqual(["generation", "texturing", "reference image generation"]);
  });

  test("each type goes to its own maker, and a job stays with the maker it started with", async () => {
    core.planAssets(root, [plan("fox"), plan("theme", "music")]);
    const wangp = new FakeProvider();
    const cloud = Object.assign(new FakeProvider(), { maker: "higgsfield" as const });
    let pictures: core.MakerId = "higgsfield";
    const service = new core.AssetService(root, (type, has) =>
      (has ?? (type === "sprite" ? pictures : "wangp")) === "higgsfield" ? cloud : wangp,
    );
    service.approve(["fox", "theme"]);
    pictures = "wangp";
    for (let i = 0; i < 3; i++) await service.tick();
    expect(service.list().map((job) => [job.maker, job.state])).toEqual([
      ["higgsfield", "ready"],
      [undefined, "ready"],
    ]);
    expect([cloud, wangp].map((host) => [...host.jobs.values()].map((job) => job.request.expect))).toEqual([["image"], ["audio"]]);
  });

  test("a lost reply or a studio restart never generates twice", async () => {
    const { host, service } = start();
    host.loseNextReply = true;
    await service.tick();
    expect(last(service).state).toBe("disconnected");
    const restarted = new core.AssetService(root, () => host);
    await restarted.tick();
    expect(last(restarted).state).toBe("queued");
    await restarted.tick();
    expect(last(restarted).state).toBe("ready");
    expect([host.submits, host.generated]).toEqual([2, 1]);
  });

  test("a lost host shows as disconnected, then the job carries on", async () => {
    const { host, service } = start();
    await service.tick();
    host.offline = true;
    await service.tick();
    expect(last(service)).toMatchObject({ state: "disconnected" });
    host.offline = false;
    await service.tick();
    expect(last(service).state).toBe("ready");
  });

  test("cancel stops the host and keeps the current asset, even if the host was away", async () => {
    const { host, service } = start();
    host.steps = 99;
    await service.tick();
    host.offline = true;
    await service.cancel(last(service).id);
    expect(last(service).state).toBe("disconnected");
    host.offline = false;
    await service.tick();
    expect(last(service).state).toBe("cancelled");
    expect([...host.jobs.values()][0]!.state).toBe("cancelled");
    expect(core.loadManifest(root).assets[0]!.current).toBe(0);
  });

  test("a job the host lost is reported, not sent again", async () => {
    const { host, service } = start();
    await service.tick();
    host.jobs.clear();
    await service.tick();
    expect(last(service)).toMatchObject({ state: "failed" });
    expect(host.submits).toBe(1);
  });

  test("a solid background is rejected and can be redone", async () => {
    const { host, service } = start();
    host.file = () => png(64, 64, true);
    await service.tick();
    await service.tick();
    expect(last(service)).toMatchObject({ state: "rejected", error: expect.stringContaining("transparent") });
    host.file = null;
    service.approve(["fox"], "with rusty edges");
    await service.tick();
    await service.tick();
    expect(last(service)).toMatchObject({ state: "ready", version: 1 });
    expect([...host.jobs.values()].at(-1)!.request.prompt).toContain("with rusty edges");
  });

  test("a blocked model is quarantined, whatever was asked for", async () => {
    const { host, service } = start(["chest"]);
    host.models = [
      { role: "generation", model: "trellis2_shape" },
      { role: "texturing", model: "supratex_texture" },
    ];
    await service.tick();
    await service.tick();
    expect(last(service)).toMatchObject({ state: "quarantined", error: expect.stringContaining("SUPRA-Tex") });
    expect(core.loadManifest(root).assets.find((one) => one.id === "chest")!.current).toBe(0);
  });

  test("quarantined sounds enter the game once the conditions are confirmed", async () => {
    const { host, service } = start(["theme"]);
    host.models = [{ role: "generation", model: "stable_audio3_medium" }];
    await service.tick();
    await service.tick();
    expect(last(service).state).toBe("quarantined");
    expect(service.recheck()).toEqual([]);
    const info = core.openProject(root);
    for (const id of ["revenue", "registered"]) core.confirmCondition(info, "stable-audio-3", id, "2026-01-01");
    core.saveProject(root, info);
    expect(service.recheck()).toEqual(["theme"]);
  });

  test("finished files wait while the game's code is being changed", async () => {
    const { service } = start();
    await service.tick();
    await service.tick(false);
    expect(core.loadManifest(root).assets[0]!.current).toBe(0);
    expect(await service.tick()).toEqual(["fox"]);
  });

  test("the style reference goes with later pictures but not with sounds", async () => {
    const { host, service } = start(["theme"]);
    core.addVersion(root, "fox", png(), user);
    core.saveProject(root, { ...core.openProject(root), style: { asset: "fox", version: 1 } });
    service.approve(["chest"]);
    await service.tick();
    const [theme, chest] = [...host.jobs.values()].map((job) => job.request);
    expect(theme!.media).toEqual([]);
    expect(chest!.media![0]).toMatchObject({ title: "style reference", name: "v1.png" });
    expect(chest!.instructions).toContain("TRELLIS.2 Texture");
  });

  test("every picture names its exact template, so Deepy does not pick another model", () => {
    start();
    const info = core.openProject(root);
    const fox = core.loadManifest(root).assets[0]!;
    const style = { name: "v1.png", data: png() };
    expect(core.buildRequest("a", fox, info).instructions).toContain('"Z Image Turbo"');
    expect(core.buildRequest("b", fox, info, undefined, style).instructions).toContain('"Qwen Edit 2511 lighx2v 4 steps"');
    expect(core.evaluateModels([{ role: "generation", model: "flux2_klein_9b" }], info)).toHaveLength(1);
  });

  test("rigged characters and unconfirmed sounds are refused before a job exists", () => {
    const { service } = start();
    core.planAssets(root, [{ ...plan("hero", "model"), description: "a rigged knight" }, plan("jump", "sfx")]);
    expect(() => service.approve(["hero"])).toThrow("static model");
    expect(() => service.approve(["jump"])).toThrow("confirm its conditions");
    expect(() => service.approve(["fox"])).toThrow("already");
    expect(service.list()).toHaveLength(1);
  });

  test("costs add up, including work that was thrown away", async () => {
    const { host, service } = start(["fox", "theme"]);
    await service.tick();
    await service.tick();
    host.file = () => png(64, 64, true);
    service.approve(["fox"]);
    await service.tick();
    await service.tick();
    expect(core.costSummary(service.list())).toEqual({
      rows: [
        { type: "sprite", jobs: 2, seconds: 10, wastedSeconds: 5 },
        { type: "music", jobs: 1, seconds: 5, wastedSeconds: 0 },
      ],
      seconds: 15,
      wastedShare: 5 / 15,
    });
    expect(last(service).gpu).toBe("Fake GPU");
  });
});
