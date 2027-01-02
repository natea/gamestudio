/**
 * Copies the pinned skills into vendor/. Usage: bun scripts/vendor-skills.ts [name] [existing clone of that one]
 * To move to a newer version: read the changes between the two commits, then change `commit` and run this again.
 */
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

/** Everything for web games. Other engines and store publishing are left out; the studio does its own publishing. */
const WEB = [
  "router",
  ...[
    "phaser-core",
    "phaser-arcade-physics",
    "threejs-scene-setup",
    "threejs-gltf-loading",
    "threejs-materials-lighting",
    "web-game-playtest",
  ].map((name) => `skills/web-engines/${name}`),
  ...[
    "ai-behavior-trees-utility-ai",
    "audio-design",
    "camera-systems",
    "dialogue-systems",
    "game-ai",
    "game-feel",
    "game-ui-ux",
    "game-visuals",
    "input-systems",
    "level-design",
    "performance-optimization",
    "physics-tuning",
    "procedural-gen",
    "save-systems",
    "shader-programming",
  ].map((name) => `skills/disciplines/${name}`),
  ...["card-game", "fps-shooter", "platformer", "puzzle", "roguelike", "rpg", "survival-crafting", "tower-defense", "visual-novel"].map(
    (name) => `skills/genres/${name}`,
  ),
  ...["game-loop", "prototype-fast"].map((name) => `skills/workflows/${name}`),
];

/** All of them, as the user asked. The ones the studio can't test with say so in its Minecraft guide. */
const MINECRAFT = [
  "modding",
  "plugin-dev",
  "datapack",
  "commands-scripting",
  "multiloader",
  "testing",
  "ci-release",
  "world-generation",
  "resource-pack",
  "imagegen",
  "server-admin",
  "worldedit-ops",
  "essentials-ops",
].map((name) => `.claude/skills/minecraft-${name}`);

export interface Source {
  /** Its folder in vendor/. */
  name: string;
  repo: string;
  commit: string;
  /** License files at the top of the repository. */
  licenses: string[];
  skills: string[];
}

export const SOURCES: Source[] = [
  {
    name: "gamedev-skills",
    repo: "https://github.com/gamedev-skills/awesome-gamedev-agent-skills",
    commit: "2edd54a2af7234030770e862b155057df79988be",
    licenses: ["LICENSE", "NOTICE"],
    skills: WEB,
  },
  {
    name: "minecraft-skills",
    repo: "https://github.com/Jahrome907/minecraft-agent-skills",
    commit: "24db50c199f6fb88c538c5685c514d5925ab3d13",
    licenses: ["LICENSE"],
    skills: MINECRAFT,
  },
];

export const vendorFolder = (source: Source) => join(import.meta.dir, "..", "vendor", source.name);

/** What differs from the pinned copy, by file. Empty when nothing does. */
export function changedFiles(pinned: Record<string, string>, now: Record<string, string>): string[] {
  return [...new Set([...Object.keys(pinned), ...Object.keys(now)])].filter((file) => pinned[file] !== now[file]).sort();
}

/** A hash for every vendored file, so any local change or partial copy shows up in the tests. */
export function hashes(root: string): Record<string, string> {
  const found: Record<string, string> = {};
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(folder, entry.name);
      const name = relative(root, path).replaceAll("\\", "/");
      if (entry.isDirectory()) walk(path);
      else if (name !== "pin.json") found[name] = createHash("sha256").update(readFileSync(path)).digest("hex");
    }
  };
  walk(root);
  return found;
}

function git(cwd: string, ...args: string[]) {
  const run = Bun.spawnSync(["git", ...args], { cwd });
  if (!run.success) throw new Error(run.stderr.toString());
  return run.stdout.toString().trim();
}

function vendor(source: Source, clone?: string) {
  const temporary = clone ? null : mkdtempSync(join(tmpdir(), "skills-"));
  const from = clone ?? temporary!;
  if (temporary) {
    git(from, "init", "-q");
    git(from, "fetch", "-q", "--depth", "1", source.repo, source.commit);
    git(from, "checkout", "-q", "FETCH_HEAD");
  }
  if (git(from, "rev-parse", "HEAD") !== source.commit || git(from, "status", "--porcelain"))
    throw new Error(`The clone must be clean and at ${source.commit}.`);
  const target = vendorFolder(source);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const file of source.licenses) cpSync(join(from, file), join(target, file));
  for (const skill of source.skills) cpSync(join(from, skill), join(target, "skills", skill.split("/").at(-1)!), { recursive: true });
  const pin = { repo: source.repo, commit: source.commit, files: hashes(target) };
  writeFileSync(join(target, "pin.json"), `${JSON.stringify(pin, null, 2)}\n`);
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  console.log(`Copied ${source.skills.length} skills to ${source.name} at ${source.commit.slice(0, 7)}.`);
}

if (import.meta.main) {
  const [name, clone] = process.argv.slice(2);
  const wanted = SOURCES.filter((source) => !name || source.name === name);
  if (!wanted.length) throw new Error(`Choose from ${SOURCES.map((source) => source.name).join(", ")}.`);
  for (const source of wanted) vendor(source, clone);
}
