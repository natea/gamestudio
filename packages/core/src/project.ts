import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { initCheckpoints } from "./checkpoints.ts";
import { readJson, writeJson } from "./files.ts";
import { loadManifest, publish } from "./manifest.ts";
import { MINECRAFT, modId, modName, modPackage, refuseMod, wantsMod } from "./minecraft.ts";
import { parseIntent } from "./policy.ts";
import { type Engine, type Intent, type Kind, type ProjectInfo, StudioError } from "./types.ts";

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
  const saved = value as Partial<ProjectInfo>;
  // Projects from before there were kinds are web games.
  const info = { ...saved, kind: saved?.kind ?? "web" } as ProjectInfo;
  const known =
    info.kind === "web"
      ? Object.hasOwn(ENGINES, info.engine)
      : info.kind === "minecraft" && typeof info.minecraft?.id === "string" && typeof info.minecraft.version === "string";
  if (info.version !== 1 || typeof info.id !== "string" || typeof info.name !== "string" || !known)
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
  const info = openProject(root);
  if (!name || name.length > 60)
    throw new StudioError(`Give the ${info.kind === "minecraft" ? "mod" : "game"} a name of at most 60 characters.`);
  if (info.kind === "minecraft") {
    if (/^(the )?minecraft\b/i.test(name))
      throw new StudioError("Minecraft's rules don't allow a mod's name to start with Minecraft. Put your own name first.");
    const path = join(root, "src/main/resources/fabric.mod.json");
    const mod = existsSync(path) ? (readJson(path) as { name?: string }) : {};
    if (mod.name === info.name) writeJson(path, { ...mod, name });
  }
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
  /** Decided from the description when missing, unless an engine is named. */
  kind?: Kind;
  engine?: Engine;
  intent?: Intent;
}

/** Where the studio's own files are: templates and skills. */
export interface Resources {
  templates: string;
  /** The vendored skills for web games. */
  skills: string;
  /** The vendored skills for Minecraft mods. */
  minecraftSkills?: string;
  /** Skills written by Game Studio itself. */
  studioSkills?: string;
  /** The readable code of Minecraft and Fabric API, once the Minecraft tools are set up. */
  minecraftCode?: string;
}

/** What a new project will be, before anything is made. Refuses what the studio can't build and test. */
export function chooseKind(request: NewProject): Kind {
  const kind = request.kind ?? (!request.engine && wantsMod(request.description) ? "minecraft" : "web");
  if (kind === "minecraft") refuseMod(request.description);
  return kind;
}

export async function createProject(
  parent: string,
  resources: Resources,
  request: NewProject,
): Promise<{ root: string; info: ProjectInfo }> {
  const description = request.description.trim();
  if (!description) throw new StudioError("Describe the game first.");
  const kind = chooseKind(request);
  const engine = request.engine ?? (kind === "web" ? chooseEngine(description) : undefined);
  const name = request.name?.trim() || nameFrom(kind === "minecraft" ? modName(description) : description);
  mkdirSync(parent, { recursive: true });
  let id = slug(name);
  for (let n = 2; existsSync(join(parent, id)); n++) id = `${slug(name)}-${n}`;
  const shared = { version: 1 as const, id, name, description, created: new Date().toISOString(), confirmations: [] };
  // Build it beside its final place, so a crash never leaves half a project in the list.
  const root = join(parent, `.new-${id}`);
  rmSync(root, { recursive: true, force: true });
  const info = engine && kind === "web" ? makeGame(root, resources, { ...request, engine }, shared) : makeMod(root, resources, shared);
  saveProject(root, info);
  if (info.kind === "web") publish(root, loadManifest(root));
  await initCheckpoints(root);
  renameSync(root, join(parent, id));
  installGuidance(join(parent, id), resources);
  return { root: join(parent, id), info };
}

type Shared = Pick<ProjectInfo, "version" | "id" | "name" | "description" | "created" | "confirmations">;

function makeGame(root: string, resources: Resources, { engine, intent }: NewProject & { engine: Engine }, shared: Shared): ProjectInfo {
  const { dimension } = ENGINES[engine];
  cpSync(join(resources.templates, "common"), root, { recursive: true });
  cpSync(join(resources.templates, engine), root, { recursive: true });
  renameSync(join(root, "gitignore"), join(root, ".gitignore"));
  const escaped = shared.name.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
  for (const file of ["package.json", "index.html", "README.md", "CLAUDE.md"]) {
    const path = join(root, file);
    const text = readFileSync(path, "utf8")
      .replaceAll("{{ID}}", shared.id)
      .replaceAll("{{NAME}}", () => (file === "index.html" ? escaped : shared.name))
      .replaceAll("{{DIMENSION}}", dimension)
      .replaceAll("{{ENGINE}}", ENGINES[engine].name);
    writeFileSync(path, text);
  }
  return { ...shared, kind: "web", engine, dimension, intent: intent ?? "commercial" };
}

/** A blank mod that builds and passes its own tests. */
function makeMod(root: string, resources: Resources, shared: Shared): ProjectInfo {
  const mod = modId(shared.id);
  const values: Record<string, string> = {
    ID: shared.id,
    MOD: mod,
    PACKAGE: modPackage(mod),
    NAME: shared.name,
    MINECRAFT: MINECRAFT.version,
    LOADER: MINECRAFT.loader,
    LOOM: MINECRAFT.loom,
    FABRIC_API: MINECRAFT.fabricApi,
  };
  cpSync(join(resources.templates, "fabric"), root, { recursive: true });
  // The packaged studio unpacks its files without this permission.
  chmodSync(join(root, "gradlew"), 0o755);
  renameSync(join(root, "gitignore"), join(root, ".gitignore"));
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.endsWith(".jar")) continue;
    const path = join(entry.parentPath, entry.name);
    const text = readFileSync(path, "utf8");
    if (!text.includes("{{")) continue;
    // A name can hold quotes, which JSON needs escaped.
    const value = (key: string) => (entry.name.endsWith(".json") ? JSON.stringify(values[key]).slice(1, -1) : values[key]!);
    writeFileSync(
      path,
      text.replace(/\{\{([A-Z_]+)\}\}/g, (whole, key) => (Object.hasOwn(values, key) ? value(key) : whole)),
    );
  }
  for (const part of ["main", "client", "gametest"])
    renameSync(join(root, "src", part, "java", "modpackage"), join(root, "src", part, "java", values.PACKAGE!));
  // Minecraft's license doesn't allow selling a mod.
  return { ...shared, kind: "minecraft", intent: "non-commercial", minecraft: { id: mod, version: MINECRAFT.version } };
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
  const info = existsSync(infoPath(root)) ? openProject(root) : null;
  const skills = skillsFor(resources, info);
  for (const folder of [".claude", ".agents"]) {
    const target = join(root, folder, "skills");
    rmSync(target, { recursive: true, force: true });
    mkdirSync(target, { recursive: true });
    for (const [name, path] of skills.folders) cpSync(path, join(target, name), { recursive: true });
    for (const file of ["LICENSE", "NOTICE"])
      if (existsSync(join(skills.licensed, file))) cpSync(join(skills.licensed, file), join(target, file));
    // Our own skill says where the game's code is on this computer.
    const own = info?.kind === "minecraft" && join(target, correctionsFor(info.minecraft.version), "SKILL.md");
    if (own)
      writeFileSync(
        own,
        readFileSync(own, "utf8").replaceAll("{{CODE}}", () => resources.minecraftCode ?? "(not set up yet)"),
      );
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
  const text = `${routerLine(readFileSync(source, "utf8")).trimEnd()}\n\n${skillList(join(root, ".agents", "skills"), info?.kind ?? "web")}`;
  for (const file of AGENT_FILES) writeFileSync(join(root, file), text);
}

/** Projects made before agents could be chosen say "Load the router skill", which only Claude Code can do. */
const routerLine = (text: string) =>
  text.replace(
    "- Load the `router` skill first and follow the skill it points to.",
    "- Start with the `router` skill (`.agents/skills/router/SKILL.md`) and follow the skill it points to.",
  );

/** The skill that corrects the vendored ones for one Minecraft version: `minecraft-fabric-26-4` for 26.4 and 26.4.1. */
export const correctionsFor = (version: string) => `minecraft-fabric-${version.split(".").slice(0, 2).join("-")}`;

/** Each kind of project gets its own guides and none of the others. Two skills with one name would hide each other, so that stops. */
function skillsFor(resources: Resources, info: ProjectInfo | null) {
  const inside = (folder: string) =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => [entry.name, join(folder, entry.name)] as const);
  if (info?.kind !== "minecraft") return { licensed: resources.skills, folders: inside(join(resources.skills, "skills")) };
  const { minecraftSkills, studioSkills } = resources;
  if (!minecraftSkills || !studioSkills) throw new StudioError("This copy of Game Studio has no Minecraft guides. Install it again.");
  const corrections = correctionsFor(info.minecraft.version);
  const folders = inside(join(minecraftSkills, "skills"));
  if (folders.some(([name]) => name === corrections))
    throw new StudioError(
      `Two guides are called ${corrections}, so neither was installed. This is a mistake in Game Studio: please report it.`,
    );
  if (!existsSync(join(studioSkills, corrections)))
    throw new StudioError(`This version of Game Studio has no guide for Minecraft ${info.minecraft.version}.`);
  return { licensed: minecraftSkills, folders: [[corrections, join(studioSkills, corrections)] as const, ...folders] };
}

/** Every installed skill with its folder, so an agent without skills support can read the one it needs. */
function skillList(folder: string, kind: Kind): string {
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
  return `## Skills\n\nGuides for ${kind === "minecraft" ? "Minecraft modding" : "game development"} are in \`.agents/skills/\` (the same as \`.claude/skills/\`). Read a skill's \`SKILL.md\` when its subject comes up. If your tool loads skills itself, use it the same way.\n\n${lines.join("\n")}\n`;
}

/** Sections of the game instructions that Game Studio owns. Games made before a section existed get it when they open. */
const STUDIO_SECTIONS = ["## Attached files", "## Asking for a new version of an asset", "## The game's store page"];
const MOD_SECTIONS = ["## New pictures", "## Asking for a new version of a picture"];
/** How mods from before they could have their own pictures begin that line. */
const NO_PICTURES = "- You can't draw pictures or record sounds.";

export function refreshInstructions(root: string, resources: Resources) {
  const path = join(root, "CLAUDE.md");
  if (!existsSync(path)) return;
  const info = existsSync(infoPath(root)) ? openProject(root) : null;
  const mod = info?.kind === "minecraft" ? info.minecraft.id : null;
  const template = readFileSync(join(resources.templates, mod ? "fabric" : "common", "CLAUDE.md"), "utf8").replaceAll(
    "{{MOD}}",
    mod ?? "{{MOD}}",
  );
  const before = readFileSync(path, "utf8");
  let text = before;
  if (mod) {
    const line = template.split("\n").find((one) => one.startsWith("- Reuse the game's own pictures"));
    text = text
      .split("\n")
      .map((one) => (line && one.startsWith(NO_PICTURES) ? line : one))
      .join("\n");
  }
  for (const heading of mod ? MOD_SECTIONS : STUDIO_SECTIONS) {
    if (text.includes(heading)) continue;
    const start = template.indexOf(heading);
    if (start < 0) continue;
    const next = template.indexOf("\n## ", start + heading.length);
    text = `${text.trimEnd()}\n\n${template.slice(start, next < 0 ? undefined : next).trim()}\n`;
  }
  if (text !== before) writeFileSync(path, text);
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
