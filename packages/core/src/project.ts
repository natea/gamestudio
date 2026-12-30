import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

/**
 * Give a game another name. Its id and folder stay. The page's title and the instructions follow when they still hold the old
 * name; words drawn by the game itself are the coding agent's work.
 */
export function renameProject(root: string, wanted: string) {
  const name = wanted.replace(/\s+/g, " ").trim();
  if (!name || name.length > 60) throw new StudioError("Give the game a name of at most 60 characters.");
  const info = openProject(root);
  const escaped = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
  const plain = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  for (const [file, olds, next] of [
    [
      "index.html",
      [escaped(info.name), plain(info.name), info.name].map((old) => `<title>${old}</title>`),
      `<title>${escaped(name)}</title>`,
    ],
    ["README.md", [`# ${info.name}\n`], `# ${name}\n`],
    ["CLAUDE.md", [`# ${info.name}\n`], `# ${name}\n`],
  ] as const) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    const old = olds.find((one) => (file === "index.html" ? text.includes(one) : text.startsWith(one)));
    if (old)
      writeFileSync(
        path,
        text.replace(old, () => next),
      );
  }
  saveProject(root, { ...info, name });
}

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
  installGuidance(join(parent, id), resources);
  return { root: join(parent, id), info };
}

/** Files only the studio writes, as path patterns. */
const STUDIO_FILES = [
  "studio.json",
  "assets/manifest.json",
  "assets/versions/**",
  "public/assets/**",
  ".studio/**",
  ".claude/**",
  ".agents/**",
  ".cursor/**",
  ".git/**",
  "CLAUDE.md",
  "AGENTS.md",
  "GEMINI.md",
];

/** Limits for agents built on Cursor's agent CLI. Path rules are given both bare and under any folder. */
const CURSOR_PERMISSIONS = {
  permissions: {
    allow: ["Shell(bun run build)", "Shell(bun)", "Shell(playtest)", "Shell(ls)"],
    deny: [...STUDIO_FILES.flatMap((path) => [`Write(${path})`, `Write(**/${path})`]), "Shell(git)"],
  },
};

/** Instructions files other agents read. They hold the same text as the project's CLAUDE.md, which stays the one source. */
export const AGENT_FILES = ["AGENTS.md", "GEMINI.md"];

/**
 * Give every coding agent the game's instructions and the pinned skills, where it looks for them. Everything written here is
 * generated, git-ignored and refreshed before each request, so it never ships with a game and an agent can't keep a change to it.
 */
export function installGuidance(root: string, resources: Resources) {
  for (const folder of [".claude", ".agents"]) {
    const target = join(root, folder, "skills");
    rmSync(target, { recursive: true, force: true });
    cpSync(join(resources.skills, "skills"), target, { recursive: true });
    for (const file of ["LICENSE", "NOTICE"]) cpSync(join(resources.skills, file), join(target, file));
    writeFileSync(join(root, folder, ".gitignore"), "*\n");
  }
  // Grok Build's agent reads its limits from here. Print mode refuses every command not allowed.
  mkdirSync(join(root, ".cursor"), { recursive: true });
  writeFileSync(join(root, ".cursor", "cli.json"), `${JSON.stringify(CURSOR_PERMISSIONS, null, 2)}\n`);
  writeFileSync(join(root, ".cursor", ".gitignore"), "*\n");
  const exclude = join(root, ".git", "info", "exclude");
  if (existsSync(join(root, ".git"))) {
    mkdirSync(dirname(exclude), { recursive: true });
    const now = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    const missing = AGENT_FILES.filter((file) => !now.split("\n").includes(`/${file}`));
    if (missing.length)
      writeFileSync(exclude, `${now}${now && !now.endsWith("\n") ? "\n" : ""}${missing.map((file) => `/${file}\n`).join("")}`);
  }
  const source = join(root, "CLAUDE.md");
  if (!existsSync(source)) return;
  const text = `${routerLine(readFileSync(source, "utf8")).trimEnd()}\n\n${skillList(resources)}`;
  for (const file of AGENT_FILES) writeFileSync(join(root, file), text);
}

/** Projects made before agents could be chosen say "Load the router skill", which only Claude Code can do. */
const routerLine = (text: string) =>
  text.replace(
    "- Load the `router` skill first and follow the skill it points to.",
    "- Start with the `router` skill (`.agents/skills/router/SKILL.md`) and follow the skill it points to.",
  );

/** Every pinned skill with its folder, so an agent without skills support can read the one it needs. */
function skillList(resources: Resources): string {
  const folder = join(resources.skills, "skills");
  const lines = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(folder, entry.name, "SKILL.md")))
    .map((entry) => {
      const head = readFileSync(join(folder, entry.name, "SKILL.md"), "utf8").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
      const described = head.match(/^description:\s*(?:[>|][-+]?\s*\n)?([\s\S]*?)(?=\n\w[\w-]*:|$)/m)?.[1] ?? "";
      const summary = described
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^["']|["']$/g, "");
      return `- \`${entry.name}\`: ${summary}`;
    });
  return `## Skills\n\nGuides for game development are in \`.agents/skills/\` (the same as \`.claude/skills/\`). Read a skill's \`SKILL.md\` when its subject comes up. If your tool loads skills itself, use it the same way.\n\n${lines.join("\n")}\n`;
}

/** Sections of the game instructions that Game Studio owns. Games made before a section existed get it when they open. */
const STUDIO_SECTIONS = ["## Attached files", "## Asking for a new version of an asset", "## The game's store page"];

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
