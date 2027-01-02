import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { texturePlaces } from "./textures.ts";
import { StudioError } from "./types.ts";

export interface Checkpoint {
  id: string;
  date: string;
  label: string;
  /** False for a snapshot of edits that were not playtested. */
  passed: boolean;
}

async function git(root: string, ...args: string[]): Promise<string> {
  let run: Bun.Subprocess<"ignore", "pipe", "pipe">;
  try {
    // Ignore the user's git settings: hooks, signing and templates must not affect checkpoints.
    run = Bun.spawn(
      [
        "git",
        "-c",
        "user.name=Game Studio",
        "-c",
        "user.email=studio@localhost",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      {
        cwd: root,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, GIT_DIR: join(root, ".git"), GIT_WORK_TREE: root },
      },
    );
  } catch {
    throw new StudioError("Git is needed to save checkpoints. Install it from https://git-scm.com and try again.");
  }
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  if (code !== 0) throw new StudioError(`Checkpoint failed: ${err.trim() || `git ${args[0]} exited with ${code}`}`);
  return out.trim();
}

export async function initCheckpoints(root: string) {
  if (!existsSync(join(root, ".git"))) await git(root, "init", "-q", "-b", "main");
}

const isDirty = async (root: string) => (await git(root, "status", "--porcelain")) !== "";

export async function saveCheckpoint(root: string, label: string, passed = true): Promise<string> {
  await git(root, "add", "-A");
  await git(root, "commit", "-q", "--allow-empty", "-m", `${passed ? "passed" : "unchecked"}: ${label.replace(/\s+/g, " ").slice(0, 200)}`);
  return git(root, "rev-parse", "HEAD");
}

/** Keep edits made outside the studio before a request changes them. */
export async function keepOutsideEdits(root: string) {
  if (await isDirty(root)) await saveCheckpoint(root, "Changes made outside the studio", false);
}

export async function listCheckpoints(root: string): Promise<Checkpoint[]> {
  const log = await git(root, "log", "--format=%H%x1f%cI%x1f%s").catch(() => "");
  return log
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id = "", date = "", subject = ""] = line.split("\x1f");
      return { id, date, label: subject.replace(/^(passed|unchecked): /, ""), passed: subject.startsWith("passed: ") };
    });
}

/** Whether the game's files differ from a checkpoint. Settings, notes and the asset wish list are left out: players never get them. */
export async function changedSince(root: string, id: string): Promise<boolean> {
  const aside = ["studio.json", "CLAUDE.md", "README.md", "assets/plan.json"].map((file) => `:(exclude)${file}`);
  const changed = await git(root, "diff", "--name-only", id, "--", ".", ...aside).catch(() => "unknown checkpoint");
  return changed !== "";
}

/** Put every tracked file back to a checkpoint, then save that as a new one, so later checkpoints stay available. */
export async function restoreCheckpoint(root: string, id: string) {
  const target = (await listCheckpoints(root)).find((one) => one.id === id);
  if (!target) throw new StudioError("That checkpoint does not exist.");
  await keepOutsideEdits(root);
  await git(root, "read-tree", "--reset", "-u", id);
  await keepSettings(root, "HEAD");
  return saveCheckpoint(root, `Restored "${target.label}"`, target.passed);
}

/** Release intent and license confirmations are decisions about the project, not part of its past, so they are not rolled back. */
async function keepSettings(root: string, from: string) {
  await git(root, "checkout", from, "--", "studio.json").catch(() => {});
}

/** Undo any change the agent made to records only the studio may write. */
export async function protectRecords(root: string) {
  const undo = async (path: string) => {
    await git(root, "checkout", "HEAD", "--", path).catch(() => {});
    await git(root, "clean", "-fdq", "--", path);
  };
  for (const path of ["studio.json", "assets/manifest.json", "assets/versions", "public/assets"]) await undo(path);
  // By the list as it was before the agent, which is back now.
  for (const path of texturePlaces(root)) await undo(path);
}

/**
 * Files only the studio writes. A run that changes one fails. Their contents are compared, because some are git-ignored and
 * the studio itself changes others between attempts. `.studio/` is left out: the studio writes there while an agent works.
 */
const WATCHED = [
  "studio.json",
  "assets/manifest.json",
  "assets/versions",
  "public/assets",
  "CLAUDE.md",
  "AGENTS.md",
  "GEMINI.md",
  ".claude",
  ".agents",
  ".cursor",
  // In a mod, these start every build and hold the hash of what they download.
  "gradlew",
  "gradle/wrapper",
];

export interface Guard {
  head: string;
  files: Map<string, number | bigint>;
}

function fingerprints(root: string): Map<string, number | bigint> {
  const found = new Map<string, number | bigint>();
  const walk = (path: string) => {
    if (!existsSync(path)) return;
    const entries = (() => {
      try {
        return readdirSync(path, { withFileTypes: true });
      } catch {
        return null;
      }
    })();
    if (!entries) return found.set(relative(root, path).replaceAll("\\", "/"), Bun.hash(readFileSync(path)));
    for (const entry of entries) walk(join(path, entry.name));
  };
  for (const name of [...WATCHED, ...texturePlaces(root)]) walk(join(root, name));
  return found;
}

/** Take note of the studio's files before an agent runs, and again after the studio changes them itself. */
export async function guardRecords(root: string, head?: string): Promise<Guard> {
  return { head: head ?? (await git(root, "rev-parse", "HEAD").catch(() => "")), files: fingerprints(root) };
}

/** The studio's files an agent run changed, with `.git` when it made or moved commits. */
export async function changedRecords(root: string, before: Guard): Promise<string[]> {
  const changed = new Set<string>();
  if ((await git(root, "rev-parse", "HEAD").catch(() => "")) !== before.head) changed.add(".git");
  const now = fingerprints(root);
  for (const [path, hash] of now) if (before.files.get(path) !== hash) changed.add(path);
  for (const path of before.files.keys()) if (!now.has(path)) changed.add(path);
  return [...changed].sort();
}

/** Undo commits an agent made, keeping the files as they are, so the attempt can be discarded like any other. */
export async function restoreHead(root: string, head: string) {
  if (head && (await git(root, "rev-parse", "HEAD").catch(() => "")) !== head) await git(root, "reset", "-q", "--soft", head);
}

/** Throw away an unfinished attempt and return to the latest checkpoint that passed. */
export async function discardAttempt(root: string) {
  const last = (await listCheckpoints(root)).find((one) => one.passed);
  if (!last) return;
  const now = await git(root, "rev-parse", "HEAD");
  await git(root, "add", "-A");
  await git(root, "read-tree", "--reset", "-u", last.id);
  await keepSettings(root, now);
  // Nothing to save when the attempt changed no files.
  if (await git(root, "diff", "--cached", "--name-only", "HEAD")) await saveCheckpoint(root, `Returned to "${last.label}"`, true);
}
