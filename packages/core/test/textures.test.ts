import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as core from "../src/index.ts";
import { png } from "./samples.ts";

const base = mkdtempSync(join(tmpdir(), "textures-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const top = join(import.meta.dir, "../../..");
const resources: core.Resources = {
  templates: join(top, "templates"),
  skills: join(top, "vendor/gamedev-skills"),
  minecraftSkills: join(top, "vendor/minecraft-skills"),
  studioSkills: join(top, "skills"),
};
const own: core.Provenance = { source: "user", date: "2027-01-01T00:00:00.000Z", models: [], steps: [], license: "My own work" };
const fox = readFileSync(join(import.meta.dir, "pictures/fox.png"));
const bow = readFileSync(join(import.meta.dir, "pictures/bow.png"));

let root: string;
let mod: string;
const path = (place: string) => join(root, place);
const textures = (place: string) => path(`src/main/resources/assets/${mod}/textures/${place}.png`);
const put = (place: string, data: string | Uint8Array) => {
  mkdirSync(dirname(path(place)), { recursive: true });
  writeFileSync(path(place), data);
};
const plan = (...list: object[]) => core.writeJson(path("assets/plan.json"), list);
const sword = { id: "ruby-sword", use: { kind: "item", name: "ruby_sword" }, purpose: "The sword", description: "A short red sword" };
const ore = { id: "ruby-ore", use: { kind: "block", name: "ruby_ore" }, purpose: "The ore", description: "Stone with red crystals" };
const asset = (id: string) => core.getAsset(core.loadManifest(root), id);

beforeEach(async () => {
  const made = await core.createProject(join(base, crypto.randomUUID()), resources, {
    description: "a Minecraft mod with rubies",
    name: "Rubies",
  });
  root = made.root;
  mod = made.info.kind === "minecraft" ? made.info.minecraft.id : "";
  await core.saveCheckpoint(root, "Starting point");
});

describe("planning pictures", () => {
  test("planned pictures get a place and a stand-in there, and nothing for a web page", () => {
    plan(sword, { ...ore, use: { ...ore.use, size: 32 } });
    expect(core.importPlan(root)).toEqual([]);
    expect(asset("ruby-sword")).toMatchObject({ type: "texture", current: 0, use: { kind: "item", name: "ruby_sword", size: 16 } });
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(Buffer.from(core.standIn("ruby_sword", 16)));
    expect(core.inspect(readFileSync(textures("block/ruby_ore"))).width).toBe(32);
    expect(existsSync(path("public"))).toBe(false);
  });

  test.each([
    [{ ...sword, use: { kind: "item", name: "Ruby-Sword" } }, "can't use the name"],
    [{ ...sword, use: { kind: "item", name: "../../fabric.mod" } }, "can't use the name"],
    [{ ...sword, use: { kind: "entity", name: "fox" } }, 'the kind "item" or "block"'],
    [{ ...sword, use: undefined }, 'needs "use"'],
    [{ ...sword, use: { ...sword.use, size: 64 } }, "16 or 32"],
    [{ ...sword, type: "sfx" }, "can't get anything else"],
    [{ ...sword, description: "An animated flame" }, "Animated pictures"],
    [{ ...sword, description: " " }, "needs a valid id"],
  ])("%j is refused", (bad, why) => {
    plan(bad);
    expect(core.importPlan(root).join()).toContain(why);
    expect(core.loadManifest(root).assets).toEqual([]);
  });

  test("two pictures can't have one place, but an item and a block can share a name", () => {
    plan(sword, { ...sword, id: "other" });
    expect(core.importPlan(root).join()).toContain("same item as ruby-sword");
    plan(sword, { ...sword, id: "other", use: { kind: "block", name: "ruby_sword" } });
    expect(core.importPlan(root)).toEqual([]);
  });

  test("a picture from outside the plan stays, and its place can't be taken", () => {
    put(`src/main/resources/assets/${mod}/textures/item/ruby_sword.png`, fox);
    put(`src/main/resources/assets/${mod}/textures/item/old.png`, fox);
    plan(sword);
    expect(core.importPlan(root).join()).toContain("another picture is there");
    plan(ore);
    expect(core.importPlan(root)).toEqual([]);
    core.removeAsset(root, "ruby-ore");
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(fox);
    expect(readFileSync(textures("item/old"))).toEqual(fox);
    expect(existsSync(textures("block/ruby_ore"))).toBe(false);
  });

  test("the agent's own test sees stand-ins before the studio takes over the list", () => {
    plan(sword);
    expect(core.tryPlan(root)).toEqual([]);
    expect(existsSync(textures("item/ruby_sword"))).toBe(true);
    expect(core.loadManifest(root).assets).toEqual([]);
    // It changes its mind about the name before it finishes.
    plan({ ...sword, use: { kind: "item", name: "ruby_blade" } });
    expect(core.tryPlan(root)).toEqual([]);
    expect(core.importPlan(root)).toEqual([]);
    expect([existsSync(textures("item/ruby_sword")), existsSync(textures("item/ruby_blade"))]).toEqual([false, true]);
    plan({ ...sword, use: {} });
    expect(core.tryPlan(root)).toHaveLength(1);
  });

  test("a new name moves the picture, and a picture that was made outlives the plan", () => {
    plan(sword);
    core.importPlan(root);
    core.addVersion(root, "ruby-sword", fox, own);
    core.useVersion(root, "ruby-sword", 1);
    const small = readFileSync(textures("item/ruby_sword"));
    plan({ ...sword, use: { kind: "item", name: "ruby_blade" } });
    expect(core.importPlan(root)).toEqual([]);
    expect(existsSync(textures("item/ruby_sword"))).toBe(false);
    expect(readFileSync(textures("item/ruby_blade"))).toEqual(small);
    plan({ ...sword, use: { kind: "block", name: "ruby_blade" } });
    expect(core.importPlan(root).join()).toContain("can't change between item and block");
    plan();
    core.importPlan(root);
    expect(readFileSync(textures("item/ruby_blade"))).toEqual(small);
    plan({ ...sword, id: "another", use: { kind: "item", name: "ruby_blade" } });
    expect(core.importPlan(root).join()).toContain("same item as ruby-sword");
  });
});

describe("versions of a picture", () => {
  beforeEach(() => {
    plan(sword, ore);
    core.importPlan(root);
  });

  test("the original and its small version are kept, and neither is used before the mod was tested", () => {
    const version = core.addVersion(root, "ruby-sword", fox, own);
    expect(version).toMatchObject({
      file: "assets/versions/ruby-sword/v1.png",
      pixel: { file: "assets/versions/ruby-sword/v1.pixel.png", size: 16 },
    });
    expect(version.provenance.steps).toEqual(["cut out and cropped, made 16×16 with at most 12 colors"]);
    expect(version.pixel!.problem).toBeUndefined();
    expect(readFileSync(path(version.file))).toEqual(fox);
    expect(asset("ruby-sword").current).toBe(0);
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(Buffer.from(core.standIn("ruby_sword", 16)));
    core.useVersion(root, "ruby-sword", 1);
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(readFileSync(path(version.pixel!.file)));
    core.useVersion(root, "ruby-sword", 0);
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(Buffer.from(core.standIn("ruby_sword", 16)));
  });

  test("another size comes from the kept original, and counts once it is used", () => {
    core.addVersion(root, "ruby-sword", bow, own);
    expect(asset("ruby-sword").versions[0]!.pixel!.problem).toContain("16×16");
    const large = core.resizePicture(root, "ruby-sword", 1, 32);
    expect(large).toMatchObject({ n: 2, pixel: { size: 32 }, provenance: { source: "user", license: "My own work" } });
    expect(large.provenance.steps).toHaveLength(1);
    expect(readFileSync(path(large.file))).toEqual(bow);
    expect(asset("ruby-sword").use!.size).toBe(16);
    core.useVersion(root, "ruby-sword", 2);
    expect(asset("ruby-sword").use!.size).toBe(32);
    expect(core.inspect(readFileSync(textures("item/ruby_sword"))).width).toBe(32);
    expect(() => core.resizePicture(root, "ruby-sword", 2, 32)).toThrow("already 32×32");
    core.setPictureSize(root, "ruby-ore", 32);
    expect(core.inspect(readFileSync(textures("block/ruby_ore"))).width).toBe(32);
  });

  test("the user's own pixel art enters the mod without a changed byte", () => {
    const small = png(16, 16);
    expect(core.addVersion(root, "ruby-sword", small, own).provenance.steps).toEqual(["used as it is, at 16×16"]);
    core.useVersion(root, "ruby-sword", 1);
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(Buffer.from(small));
  });

  test("a file that can't be a picture is refused and nothing changes", () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xff, 0xd9]);
    expect(() => core.addVersion(root, "ruby-sword", jpg, own)).toThrow("must be a PNG");
    expect(asset("ruby-sword").versions).toEqual([]);
  });

  test("a list that was tampered with is refused", () => {
    core.addVersion(root, "ruby-sword", fox, own);
    const manifest = core.loadManifest(root);
    const spoil = (change: (asset: core.Asset) => void) => {
      const copy = structuredClone(manifest);
      change(copy.assets[0]!);
      return () => core.parseManifest(copy);
    };
    expect(spoil((one) => Object.assign(one.versions[0]!.pixel!, { file: "studio.json" }))).toThrow("unexpected small picture");
    expect(spoil((one) => Object.assign(one.use!, { name: "../x" }))).toThrow("can't use the name");
    expect(spoil((one) => Object.assign(one, { use: { kind: "block", name: "ruby_ore", size: 16 } }))).toThrow("two pictures are for");
  });
});

describe("the studio's pictures in a mod", () => {
  test("an agent's change to one is noticed and undone, and other files are left alone", async () => {
    plan(sword);
    core.importPlan(root);
    await core.saveCheckpoint(root, "Planned");
    const guard = await core.guardRecords(root);
    writeFileSync(textures("item/ruby_sword"), fox);
    writeFileSync(textures("item/mine"), fox);
    expect(await core.changedRecords(root, guard)).toEqual([`src/main/resources/assets/${mod}/textures/item/ruby_sword.png`]);
    await core.protectRecords(root);
    expect(readFileSync(textures("item/ruby_sword"))).toEqual(Buffer.from(core.standIn("ruby_sword", 16)));
    expect(readFileSync(textures("item/mine"))).toEqual(fox);
    rmSync(textures("item/ruby_sword"));
    expect(await core.changedRecords(root, guard)).toHaveLength(1);
  });

  test("a picture counts as used when a model or the code names it", () => {
    plan(sword);
    core.importPlan(root);
    const { use } = asset("ruby-sword");
    const where = `src/main/resources/assets/${mod}`;
    put(`${where}/items/ruby_sword.json`, JSON.stringify({ model: { type: "minecraft:model", model: `${mod}:item/ruby_sword` } }));
    expect(core.textureUser(root, mod, use!)).toBeNull();
    put(
      `${where}/models/item/ruby_sword.json`,
      JSON.stringify({ parent: "item/handheld", textures: { layer0: `${mod}:item/ruby_sword_2` } }),
    );
    expect(core.textureUser(root, mod, use!)).toBeNull();
    put(`${where}/models/item/blade.json`, JSON.stringify({ textures: { layer0: { sprite: `${mod}:item/ruby_sword` } } }));
    expect(core.textureUser(root, mod, use!)).toBe("blade.json");
    rmSync(path(`${where}/models/item/blade.json`));
    put("src/client/java/Hud.java", `id("textures/item/ruby_sword.png")`);
    expect(core.textureUser(root, mod, use!)).toBe("Hud.java");
  });
});

describe("what the maker is asked for", () => {
  const ask = (more: Partial<core.Asset>) => {
    plan(sword, ore);
    core.importPlan(root);
    return core.buildRequest("job", { ...asset("ruby-sword"), ...more }, core.openProject(root));
  };

  test("a tool lies across its square", () => {
    const request = ask({});
    expect(request.prompt).toStartWith('For the Minecraft mod "Rubies", make: A short red sword\nIt is used as: The sword.\n');
    expect(request.prompt).toContain("bold and chunky");
    expect(request.prompt).toContain("from the bottom left corner to the top right corner");
    expect(request.finish).toEqual({ cutout: true, resize: { longest: 1024 } });
    expect(request.asset!.ask).toContain("bold and chunky");
  });

  test("another item faces the player", () => {
    const request = ask({ description: "A round red gem", purpose: "The gem" });
    expect(request.prompt).toContain("faces the viewer and fills the square");
    expect(request.prompt).not.toContain("diagonally");
  });

  test("a block is a flat surface without a cutout", () => {
    const request = ask({ use: { kind: "block", name: "ruby_ore", size: 16 }, description: "Stone with red crystals" });
    expect(request.prompt).toContain("seen straight on, filling the picture from edge to edge");
    expect(request.prompt).not.toContain("seamless");
    expect(request.finish).toEqual({ resize: { longest: 1024 } });
  });

  test("a web game's words are the same as before", async () => {
    const { root: game } = await core.createProject(join(base, crypto.randomUUID()), resources, { description: "a fox game", name: "Fox" });
    core.planAssets(game, [{ id: "wall", type: "texture", purpose: "The wall", description: "Mossy stone" }]);
    const wall = core.getAsset(core.loadManifest(game), "wall");
    const request = core.buildRequest("job", wall, core.openProject(game));
    expect(request.prompt).toBe(
      'For the game "Fox", make: Mossy stone\nIt is used as: The wall.\nMake one square seamless texture that tiles in both directions, seen straight from above, evenly lit, with no objects, text or shadows.',
    );
    expect(request.asset).not.toHaveProperty("ask");
    expect(wall).not.toHaveProperty("use");
    // A web game's list goes through unchanged, and its first version is used at once.
    core.addVersion(game, "wall", png(64, 64, true), own);
    const before = readFileSync(join(game, "assets/manifest.json"), "utf8");
    core.saveManifest(game, core.loadManifest(game));
    expect(readFileSync(join(game, "assets/manifest.json"), "utf8")).toBe(before);
    expect(JSON.parse(before).assets[0]).toMatchObject({ current: 1 });
    expect(before).not.toContain("pixel");
  });
});

describe("what the agent is told", () => {
  const instructions = () => readFileSync(path("CLAUDE.md"), "utf8");

  test("a new mod says how to plan pictures, and what it can't get", () => {
    const text = instructions();
    expect(text).toContain("assets/plan.json");
    expect(text).toContain(`\`${mod}:item/ruby_sword\``);
    expect(text).toContain("no new pictures for creatures");
    expect(text).toContain("Use my own file");
    expect(text).not.toContain("{{");
    // The example it is given works.
    const [example] = text.match(/^`(\[\{ "id": "ruby-sword", "use".*\])`$/m)!.slice(1);
    plan(...(JSON.parse(example!) as object[]));
    expect(core.importPlan(root)).toEqual([]);
  });

  test("an older mod learns it when it opens, once", () => {
    const fresh = instructions();
    const old = fresh
      .replace(/^- Reuse the game's own pictures.*$/m, "- You can't draw pictures or record sounds. Reuse the game's own.")
      .replace(/## New pictures[\s\S]*?(?=## Tests)/, "");
    writeFileSync(path("CLAUDE.md"), old);
    core.refreshInstructions(root, resources);
    const now = instructions();
    expect(now).not.toContain("You can't draw pictures or record sounds");
    for (const heading of ["## New pictures", "## Asking for a new version of a picture"]) expect(now.split(heading)).toHaveLength(2);
    expect(now).toContain(`\`${mod}:item/ruby_sword\``);
    core.refreshInstructions(root, resources);
    expect(instructions()).toBe(now);
  });
});
