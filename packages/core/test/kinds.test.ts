import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "../src/index.ts";

const base = mkdtempSync(join(tmpdir(), "kinds-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const top = join(import.meta.dir, "../../..");
const resources: core.Resources = {
  templates: join(top, "templates"),
  skills: join(top, "vendor/gamedev-skills"),
  minecraftSkills: join(top, "vendor/minecraft-skills"),
  studioSkills: join(top, "skills"),
  minecraftCode: "/tools/minecraft/code",
};
const make = (description: string, more: Partial<core.NewProject> = {}) =>
  core.createProject(join(base, crypto.randomUUID()), resources, { description, ...more });
const folders = (path: string) =>
  readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort();
const vendored = folders(join(top, "vendor/minecraft-skills/skills"));

describe("kinds of projects", () => {
  test("a project from before there were kinds opens as a web game", async () => {
    const { root } = await make("a fox in a forest");
    const path = join(root, "studio.json");
    const { kind, ...old } = core.readJson(path) as Record<string, unknown>;
    expect(kind).toBe("web");
    core.writeJson(path, old);
    expect(core.openProject(root)).toMatchObject({ kind: "web", engine: "phaser", dimension: "2D" });
  });

  test.each([
    ["Make a Minecraft mod that adds a fox whistle", "minecraft"],
    ["a mod for minecraft with lamps", "minecraft"],
    ["A Fabric mod with lamps", "minecraft"],
    ["a 3D game like Minecraft where you place blocks", "web"],
    ["a modern city builder", "web"],
  ])("%p becomes a %s project", (description, kind) => expect(core.chooseKind({ description })).toBe(kind as core.Kind));

  test.each([
    "a Minecraft plugin for my Paper server",
    "a NeoForge mod for Minecraft with lamps",
    "a Minecraft mod for Quilt",
    "a mod for Minecraft Bedrock",
  ])("%p is refused before anything is made", async (description) => {
    const parent = join(base, crypto.randomUUID());
    await expect(core.createProject(parent, resources, { description })).rejects.toThrow("can't be built and tested here yet");
    expect(existsSync(parent)).toBe(false);
  });

  test("a mod's build script can be run, even when the studio unpacked it without that permission", async () => {
    const templates = join(base, "unpacked");
    cpSync(resources.templates, templates, { recursive: true });
    chmodSync(join(templates, "fabric/gradlew"), 0o644);
    const { root } = await core.createProject(
      join(base, crypto.randomUUID()),
      { ...resources, templates },
      { description: "a mod for minecraft with lamps" },
    );
    expect(statSync(join(root, "gradlew")).mode & 0o111).toBe(0o111);
  });

  test("a mod names its versions, is never for sale, and has no Minecraft code in it", async () => {
    const { root, info } = await make('Make a Minecraft mod that adds a fox whistle called "Rex"', { intent: "commercial" });
    expect(info).toMatchObject({ kind: "minecraft", intent: "non-commercial", minecraft: { version: core.MINECRAFT.version } });
    const files = readdirSync(root, { recursive: true })
      .map(String)
      .filter((name) => !name.startsWith(".git/"));
    expect(files.filter((name) => /net\/minecraft|eula\.txt/.test(name))).toEqual([]);
    const own = files.filter((name) => /^(src|[\w.]+$)/.test(name) && /\.(java|json|gradle|properties|md)$/.test(name));
    for (const name of own)
      expect({ name, left: readFileSync(join(root, name), "utf8").match(/\{\{[A-Z_]+\}\}/) }).toEqual({ name, left: null });
    JSON.parse(readFileSync(join(root, "src/main/resources/fabric.mod.json"), "utf8"));
    expect(readFileSync(join(root, "gradle.properties"), "utf8")).toContain(`minecraft_version=${core.MINECRAFT.version}`);
  });

  test("a mod gets the fourteen Minecraft skills in every agent's folder, and no web game skill", async () => {
    const { root } = await make("a Minecraft mod with lamps");
    const expected = [...vendored, "minecraft-fabric-26-4"].sort();
    expect(expected).toHaveLength(14);
    for (const folder of [".claude", ".agents"]) expect(folders(join(root, folder, "skills"))).toEqual(expected);
    const own = readFileSync(join(root, ".agents/skills/minecraft-fabric-26-4/SKILL.md"), "utf8");
    expect(own).toContain("/tools/minecraft/code");
    expect(own).not.toContain("{{CODE}}");
    for (const file of ["CLAUDE.md", "AGENTS.md", "GEMINI.md"]) {
      const text = readFileSync(join(root, file), "utf8");
      // The corrections come first and win.
      expect(text).toContain("Start with the `minecraft-fabric-26-4` skill");
      expect(text).toContain("Its corrections win over every other skill");
    }
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).not.toContain("phaser");
  });

  test("a web game gets none of them", async () => {
    const { root } = await make("a fox in a forest");
    for (const folder of [".claude", ".agents"])
      expect(folders(join(root, folder, "skills")).filter((name) => name.startsWith("minecraft"))).toEqual([]);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).not.toContain("inecraft");
  });

  test("two skills with one name stop the install", async () => {
    const clash = join(base, "clash");
    cpSync(resources.minecraftSkills!, clash, { recursive: true });
    mkdirSync(join(clash, "skills/minecraft-fabric-26-4"));
    writeFileSync(join(clash, "skills/minecraft-fabric-26-4/SKILL.md"), "---\nname: x\n---\n");
    const { root } = await make("a Minecraft mod with lamps");
    expect(() => core.installGuidance(root, { ...resources, minecraftSkills: clash })).toThrow(
      "Two guides are called minecraft-fabric-26-4",
    );
  });

  test("renaming a mod changes its name in the game and keeps its id", async () => {
    const { root, info } = await make("a Minecraft mod with lamps");
    core.renameProject(root, "Night Lamps");
    const mod = core.readJson(join(root, "src/main/resources/fabric.mod.json")) as { id: string; name: string };
    expect(mod.name).toBe("Night Lamps");
    expect(info.kind === "minecraft" && info.minecraft.id).toBe(mod.id);
    expect(() => core.renameProject(root, "Minecraft Lamps")).toThrow("Minecraft");
  });
});
