import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initCheckpoints } from "./checkpoints.ts";
import { readJson, writeJson } from "./files.ts";
import { loadManifest, publish } from "./manifest.ts";
import { parseIntent } from "./policy.ts";
import { type Engine, type Intent, type ProjectInfo, StudioError } from "./types.ts";

export const ENGINES: Record<Engine, { name: string; dimension: "2D" | "3D" }> = {
  phaser: { name: "Phaser", dimension: "2D" },
  three: { name: "three.js", dimension: "3D" },
};

const UNSUPPORTED: [RegExp, string][] = [
  [/\bunity(?!\s+(of|between|among))\b.{0,20}\b(engine|game|project)|\b(in|with|using|for) unity\b/i, "Unity"],
  [/\bunreal( engine)?\b/i, "Unreal Engine"],
  [/\bgodot\b/i, "Godot"],
  [/\broblox\b/i, "Roblox"],
  [/\bgame ?maker\b/i, "GameMaker"],
  [/\bpygame\b/i, "pygame"],
  [/\bbevy\b/i, "Bevy"],
  [/\b(defold|l[oö]ve2d|pixi\.?js|babylon\.?js|rpg maker|construct 3)\b/i, "That engine"],
];

/** Picks the engine from the description, so the user never has to. */
export function chooseEngine(description: string): Engine {
  if (/\bphaser\b/i.test(description)) return "phaser";
  if (/\bthree\.?js\b/i.test(description)) return "three";
  const unsupported = UNSUPPORTED.find(([pattern]) => pattern.test(description));
  if (unsupported) throw new StudioError(`${unsupported[1]} is not supported yet. Choose Phaser for a 2D game or three.js for a 3D game.`);
  if (/\b2d\b/i.test(description)) return "phaser";
  return /\b3d\b|first[- ]person|third[- ]person|\bfps\b|flight sim|driving sim/i.test(description) ? "three" : "phaser";
}

const infoPath = (root: string) => join(root, "studio.json");

export function parseProject(value: unknown): ProjectInfo {
  const info = value as ProjectInfo;
  if (info?.version !== 1 || typeof info.id !== "string" || typeof info.name !== "string" || !Object.hasOwn(ENGINES, info.engine))
    throw new StudioError("studio.json is not a project this version of Game Studio can open.");
  return { ...info, intent: parseIntent(info.intent), confirmations: Array.isArray(info.confirmations) ? info.confirmations : [] };
}

export const openProject = (root: string): ProjectInfo => {
  if (!existsSync(infoPath(root))) throw new StudioError("That folder is not a Game Studio project.");
  return parseProject(readJson(infoPath(root)));
};

export const saveProject = (root: string, info: ProjectInfo) => writeJson(infoPath(root), parseProject(info));

const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-$/, "") || "game";

const nameFrom = (description: string) => {
  // The first phrase, without the small words that a cut can leave at its end.
  const words = description
    .trim()
    .split(/[.,;:!?\n]/)[0]!
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(" ")
    .replace(/(\s+(a|an|the|in|on|of|to|and|or|with|for|from|by|at|where|who|that|while|is|are))+$/i, "");
  return words.charAt(0).toUpperCase() + words.slice(1, 60);
};

export interface NewProject {
  description: string;
  name?: string;
  engine?: Engine;
  intent?: Intent;
}

/** Where the studio's own files are: templates and vendored skills. */
export interface Resources {
  templates: string;
  skills: string;
}

export async function createProject(
  parent: string,
  resources: Resources,
  request: NewProject,
): Promise<{ root: string; info: ProjectInfo }> {
  const description = request.description.trim();
  if (!description) throw new StudioError("Describe the game first.");
  const engine = request.engine ?? chooseEngine(description);
  const name = request.name?.trim() || nameFrom(description);
  mkdirSync(parent, { recursive: true });
  let id = slug(name);
  for (let n = 2; existsSync(join(parent, id)); n++) id = `${slug(name)}-${n}`;
  const { dimension } = ENGINES[engine];
  const info: ProjectInfo = {
    version: 1,
    id,
    name,
    description,
    engine,
    dimension,
    intent: request.intent ?? "commercial",
    created: new Date().toISOString(),
    confirmations: [],
  };
  // Build it beside its final place, so a crash never leaves half a project in the list.
  const root = join(parent, `.new-${id}`);
  rmSync(root, { recursive: true, force: true });
  cpSync(join(resources.templates, "common"), root, { recursive: true });
  cpSync(join(resources.templates, engine), root, { recursive: true });
  renameSync(join(root, "gitignore"), join(root, ".gitignore"));
  const escaped = name.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
  for (const file of ["package.json", "index.html", "README.md", "CLAUDE.md"]) {
    const path = join(root, file);
    const text = readFileSync(path, "utf8")
      .replaceAll("{{ID}}", id)
      .replaceAll("{{NAME}}", () => (file === "index.html" ? escaped : name))
      .replaceAll("{{DIMENSION}}", dimension)
      .replaceAll("{{ENGINE}}", ENGINES[engine].name);
    writeFileSync(path, text);
  }
  saveProject(root, info);
  publish(root, loadManifest(root));
  await initCheckpoints(root);
  renameSync(root, join(parent, id));
  installSkills(join(parent, id), resources);
  return { root: join(parent, id), info };
}

/** The agent reads skills from the project folder. They are git-ignored and refreshed, so they never ship with a game. */
export function installSkills(root: string, resources: Resources) {
  const target = join(root, ".claude", "skills");
  rmSync(target, { recursive: true, force: true });
  cpSync(join(resources.skills, "skills"), target, { recursive: true });
  for (const file of ["LICENSE", "NOTICE"]) cpSync(join(resources.skills, file), join(root, ".claude", "skills", file));
  writeFileSync(join(root, ".claude", ".gitignore"), "*\n");
}

/** Sections of the game instructions that Game Studio owns. Games made before a section existed get it when they open. */
const STUDIO_SECTIONS = ["## Attached files", "## Asking for a new version of an asset"];

export function refreshInstructions(root: string, resources: Resources) {
  const path = join(root, "CLAUDE.md");
  if (!existsSync(path)) return;
  const template = readFileSync(join(resources.templates, "common", "CLAUDE.md"), "utf8");
  let text = readFileSync(path, "utf8");
  for (const heading of STUDIO_SECTIONS) {
    if (text.includes(heading)) continue;
    const start = template.indexOf(heading);
    if (start < 0) continue;
    const next = template.indexOf("\n## ", start + heading.length);
    text = `${text.trimEnd()}\n\n${template.slice(start, next < 0 ? undefined : next).trim()}\n`;
  }
  if (text !== readFileSync(path, "utf8")) writeFileSync(path, text);
}

export function listProjects(parent: string): { root: string; info: ProjectInfo }[] {
  if (!existsSync(parent)) return [];
  return readdirSync(parent, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .flatMap((entry) => {
      const root = join(parent, entry.name);
      try {
        return [{ root, info: openProject(root) }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.info.created.localeCompare(a.info.created));
}
