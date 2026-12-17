import { existsSync } from "node:fs";
import { join } from "node:path";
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
  for (const path of ["studio.json", "assets/manifest.json", "assets/versions", "public/assets"]) {
    await git(root, "checkout", "HEAD", "--", path).catch(() => {});
    await git(root, "clean", "-fdq", "--", path);
  }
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
