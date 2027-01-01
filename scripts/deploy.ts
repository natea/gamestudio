/** Puts one commit into production: bun scripts/deploy.ts [--force] [--wait minutes] [--any-commit] [--host ssh-name] */
import { join } from "node:path";
import { parseArgs } from "node:util";
import info from "../apps/studio/package.json";
import { SOURCES } from "../apps/studio/src/build.ts";
import { askStudio, health, must, overSsh, PORT, type Remote, run } from "./remote.ts";

export interface Deploy {
  /** The checkout to deploy. */
  top: string;
  remote: Remote;
  /** Builds the program and returns the packed file. */
  pack: () => Promise<Blob>;
  say?: (text: string) => void;
  force?: boolean;
  anyCommit?: boolean;
  /** How long to wait for the studio to be idle. */
  waitSeconds?: number;
  /** How long a new version has to answer. */
  healthSeconds?: number;
  /** How long one question about being idle may take. */
  askSeconds?: number;
  port?: number;
}

const KEEP = 5;

/** The commit to deploy. Refused when it isn't exactly what is on disk, or isn't merged. */
export async function readyCommit(top: string, anyCommit = false): Promise<string> {
  const git = async (...args: string[]) => {
    const { code, out, err } = await run(["git", "-C", top, ...args]);
    if (code) throw new Error(`git ${args[0]} failed: ${err}`);
    return out;
  };
  const changed = await git("status", "--porcelain", "--", ...SOURCES);
  if (changed) throw new Error(`These files have changes that are not committed, so nothing was deployed:\n${changed}`);
  const commit = await git("rev-parse", "HEAD");
  if (anyCommit) return commit;
  await git("fetch", "--quiet", "origin", "main");
  if ((await run(["git", "-C", top, "merge-base", "--is-ancestor", commit, "origin/main"])).code)
    throw new Error("This commit is not on origin/main, so nothing was deployed. Merge it first, or use --any-commit to try a branch.");
  return commit;
}

/** Wait until no game is being changed. The studio refuses new changes from here on. */
async function drain({ remote, say = console.log, waitSeconds = 20 * 60, askSeconds = 20, port = PORT }: Deploy) {
  const end = Date.now() + waitSeconds * 1000;
  for (let last = ""; ; ) {
    const seconds = Math.max(0, Math.min(askSeconds, (end - Date.now()) / 1000));
    const answer = JSON.parse(await must(remote, askStudio(port, "/api/drain", { seconds }))) as {
      idle?: boolean;
      games?: { name: string; doing: string }[];
      error?: string;
    };
    if (!answer.games) throw new Error(`The studio did not say whether it is idle: ${answer.error ?? "no answer"}`);
    if (answer.idle) return;
    const busy = answer.games.map(({ name, doing }) => `${name} (${doing})`).join(", ");
    if (Date.now() >= end) throw new Error(`The studio is still busy, so nothing was changed: ${busy}. Try again later, or use --force.`);
    if (busy !== last) say(`Waiting for ${busy}`);
    last = busy;
  }
}

/** Point `current` at a release and start it. */
const start = (release: string) =>
  `cd "$HOME/game-studio" && ln -sfn 'releases/${release}' current && systemctl --user restart game-studio`;

/** Whether the studio answers in time, as the wanted commit when one is given. */
async function answers(remote: Remote, port: number, seconds: number, commit?: string) {
  for (const end = Date.now() + seconds * 1000; ; await Bun.sleep(Math.min(1000, seconds * 100))) {
    const found = await health(remote, port);
    if (found && (!commit || found.commit === commit)) return true;
    if (Date.now() > end) return false;
  }
}

export async function deploy(options: Deploy): Promise<string> {
  const { top, remote, pack, say = console.log, force = false, healthSeconds = 60, port = PORT } = options;
  const commit = await readyCommit(top, options.anyCommit);
  const release = `${info.version}-${commit.slice(0, 7)}`;
  const installed = await must(
    remote,
    `[ -e "$HOME/.config/systemd/user/game-studio.service" ] || { echo 'The service is not installed there. Run scripts/install-service.sh first.' >&2; exit 1; }
readlink "$HOME/game-studio/current" || true`,
  );
  const previous = installed.split("/").pop() ?? "";
  const running = await health(remote, port);
  if (previous === release && running?.commit === commit) {
    say(`${release} is already running.`);
    return release;
  }

  say(`Building ${release}`);
  const file = await pack();
  say("Copying it");
  // Unpacked beside its place, so a copy that was cut off is never started.
  await must(
    remote,
    `set -e; cd "$HOME/game-studio/releases"; rm -rf '${release}.new'; mkdir '${release}.new'
tar xzf - --strip-components=1 -C '${release}.new'
[ -x '${release}.new/game-studio' ]`,
    file,
  );

  if (force) say("Not waiting for the studio to be idle: a change in progress will be undone.");
  else if (running) {
    // Whatever goes wrong from here until the switch, the studio must take work again.
    try {
      await drain(options);
    } catch (error) {
      await remote(`${askStudio(port, "/api/drain/cancel", {})}; rm -rf "$HOME/game-studio/releases/${release}.new"`);
      throw error;
    }
  } else if ((await remote("systemctl --user is-active --quiet game-studio")).code === 0)
    throw new Error("The studio is running but does not answer, so it can't say whether it is busy. Nothing was changed. Use --force.");

  say("Starting it");
  const switched = await remote(
    `set -e; cd "$HOME/game-studio/releases"; date -u +%Y-%m-%dT%H:%M:%SZ > '${release}.new/installed'
rm -rf '${release}'; mv '${release}.new' '${release}'; ${start(release)}`,
  );
  if (switched.code || !(await answers(remote, port, healthSeconds, commit))) {
    const why = `${release} did not start${switched.err ? `: ${switched.err}` : ` within ${healthSeconds} seconds`}. See why with: journalctl --user -u game-studio`;
    if (!previous || previous === release) {
      await remote("systemctl --user stop game-studio");
      throw new Error(`${why}\nThere is no earlier version to go back to, so the studio is stopped.`);
    }
    await remote(start(previous));
    const back = await answers(remote, port, healthSeconds);
    throw new Error(`${why}\n${back ? `${previous} is running again.` : `${previous} was put back, but it does not answer either.`}`);
  }

  // The newest are kept to go back to. The one in use is always the newest.
  const old = `cd "$HOME/game-studio/releases" && rm -rf ./*.new && ls -1t | tail -n +${KEEP + 1} | while read -r one; do rm -rf "./$one"; done`;
  await remote(old);
  say(`${release} is running.`);
  return release;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      force: { type: "boolean" },
      "any-commit": { type: "boolean" },
      wait: { type: "string", default: "20" },
      host: { type: "string", default: "spark" },
    },
  });
  const top = join(import.meta.dir, "..");
  const target = "linux-arm64";
  const minutes = Number(values.wait);
  try {
    if (!(minutes >= 0)) throw new Error("--wait takes a number of minutes.");
    await deploy({
      top,
      remote: overSsh(values.host),
      force: values.force,
      anyCommit: values["any-commit"],
      waitSeconds: minutes * 60,
      async pack() {
        const built = await run([process.execPath, join(top, "scripts/package.ts"), target]);
        if (built.code) throw new Error(`The program could not be built.\n${built.err || built.out}`);
        return Bun.file(join(top, "release", `game-studio-${info.version}-${target}.tar.gz`));
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
