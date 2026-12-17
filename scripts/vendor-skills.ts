/**
 * Copies the pinned game development skills into vendor/. Usage: bun scripts/vendor-skills.ts [existing clone]
 * To move to a newer version: read the changes between the two commits, then change COMMIT and run this again.
 */
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

export const REPO = "https://github.com/gamedev-skills/awesome-gamedev-agent-skills";
export const COMMIT = "70affc740b0922045f13f673e582c9605b3e7069";
export const VENDOR = join(import.meta.dir, "..", "vendor", "gamedev-skills");

/** Everything for web games. Other engines and store publishing are left out; the studio does its own publishing. */
const SKILLS = [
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

/** A hash for every vendored file, so any local change or partial copy shows up in the tests. */
export function hashes(root = VENDOR): Record<string, string> {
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

if (import.meta.main) {
  let source = process.argv[2];
  const temporary = source ? null : mkdtempSync(join(tmpdir(), "skills-"));
  if (temporary) {
    source = temporary;
    git(source, "init", "-q");
    git(source, "fetch", "-q", "--depth", "1", REPO, COMMIT);
    git(source, "checkout", "-q", "FETCH_HEAD");
  }
  if (git(source!, "rev-parse", "HEAD") !== COMMIT || git(source!, "status", "--porcelain"))
    throw new Error(`The clone must be clean and at ${COMMIT}.`);
  rmSync(VENDOR, { recursive: true, force: true });
  mkdirSync(VENDOR, { recursive: true });
  for (const file of ["LICENSE", "NOTICE"]) cpSync(join(source!, file), join(VENDOR, file));
  for (const skill of SKILLS) cpSync(join(source!, skill), join(VENDOR, "skills", skill.split("/").at(-1)!), { recursive: true });
  writeFileSync(join(VENDOR, "pin.json"), `${JSON.stringify({ repo: REPO, commit: COMMIT, files: hashes() }, null, 2)}\n`);
  if (temporary) rmSync(temporary, { recursive: true, force: true });
  console.log(`Copied ${SKILLS.length} skills at ${COMMIT.slice(0, 7)}.`);
}
