import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** What is running. A studio started from its source only knows its version. */
export interface Build {
  version: string;
  commit?: string;
  built?: string;
  /** When a deploy put it on this computer. */
  installed?: string;
}

/** Everything that ends up in the packaged program. */
export const SOURCES = ["apps", "packages", "templates", "vendor", "skills", "plugins", "scripts", "package.json", "bun.lock"];

const git = (top: string, ...args: string[]) => {
  const run = Bun.spawnSync(["git", ...args], { cwd: top, stdout: "pipe", stderr: "ignore" });
  return run.exitCode ? "" : run.stdout.toString().trim();
};

/** The commit being packaged. Uncommitted changes are named, so such a build never passes for the commit itself. */
export function buildFacts(top: string) {
  const commit = git(top, "rev-parse", "HEAD");
  const changed = commit && git(top, "status", "--porcelain", "--", ...SOURCES);
  return { commit: changed ? `${commit}+changes` : commit, built: new Date().toISOString() };
}

/** `scripts/package.ts` replaces the two names below with their values, and a deploy writes `installed` beside the program. */
export function packagedBuild(
  version: string,
  program: string,
  facts = { commit: process.env.GAMESTUDIO_COMMIT, built: process.env.GAMESTUDIO_BUILT },
): Build {
  const note = join(dirname(program), "installed");
  const installed = existsSync(note) ? readFileSync(note, "utf8").trim() : "";
  return { version, commit: facts.commit || undefined, built: facts.built || undefined, installed: installed || undefined };
}
