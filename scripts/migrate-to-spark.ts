/**
 * Copies the games and settings of the studio on this computer to the one on the server, once.
 * bun scripts/migrate-to-spark.ts           Shows what would be copied. Nothing is copied and the server is not asked anything.
 * bun scripts/migrate-to-spark.ts --list    The same, with every file.
 * bun scripts/migrate-to-spark.ts --go      Does it. Stop the studio on this computer first.
 * Nothing on this computer is changed or deleted.
 */
import { existsSync, lstatSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import type { Settings } from "../apps/studio/src/home.ts";
import { listProjects, readJson } from "../packages/core/src/index.ts";
import { health, must, overSsh, PORT, type Remote, run } from "./remote.ts";

/** Made again on the server, or secret. Packages and builds are only left out at the top of a game, where the studio makes them. */
const LEFT_OUT = ["/node_modules/", "/dist/", ".DS_Store", "secrets.json", "link-key", "higgsfield-key"];
const copy = (from: string, to: string, ...more: string[]) => [
  "rsync",
  "-a",
  ...more,
  ...LEFT_OUT.map((name) => `--exclude=${name}`),
  `${from}/`,
  `${to}/`,
];

export interface Listed {
  id: string;
  files: string[];
  bytes: number;
}

/** What would be copied, as rsync itself lists it. */
export async function copyList(projects: string): Promise<Listed[]> {
  const empty = mkdtempSync(join(tmpdir(), "studio-move-"));
  try {
    const all: Listed[] = [];
    for (const { root } of listProjects(projects)) {
      const { code, out, err } = await run(copy(root, empty, "-n", "-v"));
      if (code) throw new Error(`${basename(root)} could not be listed: ${err}`);
      // Folders and rsync's own lines are not files.
      const files = out.split("\n").filter((line) => {
        const path = join(root, line.replace(/ -> .*$/, ""));
        return line && existsSync(path) && !lstatSync(path).isDirectory();
      });
      const bytes = files.reduce((sum, file) => sum + lstatSync(join(root, file.replace(/ -> .*$/, ""))).size, 0);
      all.push({ id: basename(root), files, bytes });
    }
    return all.sort((a, b) => a.id.localeCompare(b.id));
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
}

/** The same settings, for the server: its own games folder, and the render host beside it. */
export function movedSettings(settings: Settings, home: string): Settings {
  const { hostSkipped: _, ...kept } = settings;
  return { ...kept, projects: `${home}/Games`, host: { address: "http://127.0.0.1:7860", networkIsPrivate: false } };
}

export interface Move {
  settings: Settings;
  remote: Remote;
  /** How rsync names a folder in the server's home. */
  target: (path: string) => string;
  /** Whether a studio still runs on this computer. */
  runsHere: () => Promise<boolean>;
  again?: boolean;
  say?: (text: string) => void;
  port?: number;
  healthSeconds?: number;
}

/** Returns the games that did not build or pass their playtest there. */
export async function move(options: Move): Promise<string[]> {
  const { settings, remote, target, say = console.log, port = PORT, healthSeconds = 60 } = options;
  if (await options.runsHere())
    throw new Error("The studio on this computer is still running. Stop it first, so no game changes while it is copied.");
  const home = await must(
    remote,
    `[ -x "$HOME/game-studio/current/game-studio" ] || { echo 'No studio is installed there. Run scripts/deploy.ts first.' >&2; exit 1; }
printf %s "$HOME"`,
  );
  // By now people work there, and a second copy would put older files over theirs.
  if (!options.again && !(await remote(`[ -e "$HOME/.gamestudio/moved" ]`)).code)
    throw new Error(
      "The games were already moved. A second move would undo changes made on the server. Use --again if that is what you want.",
    );

  await must(remote, `systemctl --user stop game-studio; mkdir -p "$HOME/Games" && mkdir -p -m 700 "$HOME/.gamestudio"`);
  const ids = listProjects(settings.projects)
    .map(({ root }) => basename(root))
    .sort();
  for (const id of ids) {
    say(`Copying ${id}`);
    const { code, err } = await run(copy(join(settings.projects, id), target(`Games/${id}`)));
    if (code) throw new Error(`${id} could not be copied, so the move stopped. It can be started again.\n${err}`);
  }
  const text = `${JSON.stringify(movedSettings(settings, home), null, 2)}\n`;
  await must(remote, `umask 077; cat > "$HOME/.gamestudio/settings.json"`, new Blob([text]));

  const results: { game: string; result: string; why: string }[] = [];
  for (const id of ids) {
    say(`Building and playing ${id}`);
    // The studio's own check: it installs the packages for that computer, builds the game and plays it.
    const { code, out, err } = await remote(
      `set -a; . "$HOME/.config/game-studio.env"; set +a; nice "$HOME/game-studio/current/game-studio" --playtest "$HOME/Games/${id}"`,
    );
    results.push({ game: id, result: code ? "FAILED" : "passed", why: code ? (out || err).slice(0, 300) : (out.split("\n")[0] ?? "") });
  }
  console.table(results);
  await must(remote, `touch "$HOME/.gamestudio/moved"; systemctl --user start game-studio`);
  for (const end = Date.now() + healthSeconds * 1000; !(await health(remote, port)); await Bun.sleep(500))
    if (Date.now() > end)
      throw new Error("The games were copied, but the studio there does not answer. See: journalctl --user -u game-studio");
  return results.filter((one) => one.result === "FAILED").map((one) => one.game);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      go: { type: "boolean" },
      list: { type: "boolean" },
      again: { type: "boolean" },
      host: { type: "string", default: "spark" },
    },
  });
  try {
    const settings = readJson(join(process.env.GAMESTUDIO_HOME || join(homedir(), ".gamestudio"), "settings.json")) as Settings;
    if (!values.go) {
      const all = await copyList(settings.projects);
      if (values.list) for (const { id, files } of all) for (const file of files) console.log(`${id}/${file}`);
      const size = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
      console.table(all.map(({ id, files, bytes }) => ({ game: id, files: files.length, size: size(bytes) })));
      console.log(`${all.length} games, ${size(all.reduce((sum, one) => sum + one.bytes, 0))}, and the settings. No keys or passwords.`);
      console.log("Nothing was copied. Run it again with --go to do it.");
    } else {
      const remote = overSsh(values.host);
      const failed = await move({
        settings,
        remote,
        again: values.again,
        target: (path) => `${values.host}:${path}`,
        runsHere: () =>
          fetch(`http://127.0.0.1:${PORT}/`).then(
            () => true,
            () => false,
          ),
      });
      console.log(failed.length ? `These games need a look: ${failed.join(", ")}` : "Every game builds and passes its playtest.");
      const link = `. "$HOME/.config/game-studio.env"; printf 'http://%s:${PORT}/#%s' "$GAMESTUDIO_SHARE" "$(cat "$HOME/.gamestudio/link-key")"`;
      console.log(`The new link. Give it only to people you trust with the studio:\n\n  ${await must(remote, link)}\n`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
