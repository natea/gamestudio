/** Moves and backs up between two folders that stand in for two computers. */
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Settings } from "../apps/studio/src/home.ts";
import { copyList, type Move, move, movedSettings } from "./migrate-to-spark.ts";
import { type Remote, run } from "./remote.ts";

const SECRET = "a-secret-nobody-may-copy";
const put = (root: string, files: Record<string, string>, mode = 0o644) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text, { mode });
  }
};
const files = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();

const game = (id: string) =>
  JSON.stringify({
    version: 1,
    id,
    name: id,
    description: "A game",
    engine: "phaser",
    dimension: "2D",
    intent: "commercial",
    created: "2026-01-01T00:00:00Z",
    confirmations: [],
  });
const KEPT = [
  ".git/HEAD",
  ".studio/conversation.json",
  ".studio/jobs.json",
  "assets/files/hero.png",
  "src/dist/kept.ts",
  "src/main.ts",
  "studio.json",
];

/** A home folder with two games, something that is not a game, and every kind of secret the studio has had. */
function oldHome() {
  const home = mkdtempSync(join(tmpdir(), "move-old-"));
  for (const id of ["fox", "wolf"]) {
    put(join(home, "Games", id), Object.fromEntries(KEPT.map((path) => [path, path === "studio.json" ? game(id) : `${id} ${path}`])));
    put(join(home, "Games", id), { "node_modules/x/index.js": "x", "dist/index.html": "x", ".DS_Store": "x" });
    put(join(home, "Games", id), { "secrets.json": SECRET, "link-key": SECRET });
  }
  put(join(home, "Games"), { "Old ROMs/readme.txt": "not a game" });
  const settings: Settings = {
    projects: join(home, "Games"),
    agent: "claude",
    host: { address: "https://far.example", networkIsPrivate: true },
    repairs: 4,
    minutes: 60,
    itch: { fox: "me/fox" },
    models: { claude: { model: "opus" } },
  };
  put(join(home, ".gamestudio"), {
    "settings.json": JSON.stringify(settings),
    "secrets.json": SECRET,
    "link-key": SECRET,
    "higgsfield-key": SECRET,
    "itch-browser/Cookies": SECRET,
    "bin/bun": "x",
  });
  return { home, settings };
}

test("the list of what would be copied has every game and its history, and no secret, package or build", async () => {
  const { home, settings } = oldHome();
  const before = files(home);
  const all = await copyList(settings.projects);
  expect(all.map((one) => one.id)).toEqual(["fox", "wolf"]);
  for (const one of all) {
    expect(one.files.sort()).toEqual(KEPT);
    expect(one.bytes).toBeGreaterThan(0);
  }
  expect(files(home)).toEqual(before);
});

test("settings are rewritten for the server, and the rest is kept", () => {
  const { settings } = oldHome();
  expect(movedSettings({ ...settings, hostSkipped: true }, "/home/me")).toEqual({
    ...settings,
    projects: "/home/me/Games",
    host: { address: "http://127.0.0.1:7860", networkIsPrivate: false },
  });
});

/** A server with a studio whose playtest fails for one game. */
function newHome() {
  const home = mkdtempSync(join(tmpdir(), "move-new-"));
  const log = join(home, "log");
  put(
    home,
    {
      "game-studio/current/game-studio": `#!/bin/sh\necho "$CHROME_PATH $@" >> ${log}\ncase "$2" in *wolf) echo "The game failed:"; exit 1;; esac\necho "The game passed."\n`,
      "bin/systemctl": `#!/bin/sh\necho "$@" >> ${log}\n`,
      "bin/curl": `#!/bin/sh\necho '{"ok":true}'\n`,
    },
    0o755,
  );
  put(home, { ".config/game-studio.env": "GAMESTUDIO_SHARE=server.test\nCHROME_PATH=/chrome\n" });
  const remote: Remote = (script, input) => run(["env", `HOME=${home}`, `PATH=${home}/bin:${process.env.PATH}`, "sh", "-c", script], input);
  return { home, remote, log: () => readFileSync(log, "utf8").trim().split("\n") };
}

test("a move brings the games, tests each one there, and leaves the old computer as it was", async () => {
  const old = oldHome();
  const there = newHome();
  const before = files(old.home).map((path) => [path, readFileSync(join(old.home, path), "utf8")]);
  const options: Move = {
    settings: old.settings,
    remote: there.remote,
    target: (path) => join(there.home, path),
    runsHere: async () => true,
    say: () => {},
  };
  expect(move(options)).rejects.toThrow("still running");
  expect(existsSync(join(there.home, "Games"))).toBe(false);

  const go = { ...options, runsHere: async () => false };
  expect(await move(go)).toEqual(["wolf"]);
  expect(files(join(there.home, "Games"))).toEqual(["fox", "wolf"].flatMap((id) => KEPT.map((path) => `${id}/${path}`)).sort());
  expect(files(join(there.home, ".gamestudio"))).toEqual(["moved", "settings.json"]);
  expect(statSync(join(there.home, ".gamestudio/settings.json")).mode & 0o777).toBe(0o600);
  expect(JSON.parse(readFileSync(join(there.home, ".gamestudio/settings.json"), "utf8")).projects).toBe(join(there.home, "Games"));
  expect(there.log()).toEqual([
    "--user stop game-studio",
    `/chrome --playtest ${there.home}/Games/fox`,
    `/chrome --playtest ${there.home}/Games/wolf`,
    "--user start game-studio",
  ]);
  for (const path of files(there.home)) expect(readFileSync(join(there.home, path), "utf8")).not.toContain(SECRET);
  expect(files(old.home).map((path) => [path, readFileSync(join(old.home, path), "utf8")])).toEqual(before);

  // People work there now, so it is not done again by mistake.
  expect(move(go)).rejects.toThrow("already moved");
}, 60000);

test("two backups share what did not change, hold no secret, and are pruned after 14 days", async () => {
  const { home } = oldHome();
  const to = join(mkdtempSync(join(tmpdir(), "backup-")), "copies");
  const backup = () =>
    run(["env", "BACKUP_HOST=", `BACKUP_FROM=${home}`, `BACKUP_TO=${to}`, "bash", join(import.meta.dir, "backup-from-spark.sh")]);
  expect(await backup()).toMatchObject({ code: 0, err: "" });
  const [first] = readdirSync(to);
  expect(files(join(to, first!))).toEqual(
    ["fox", "wolf"]
      .flatMap((id) => [...KEPT, ".DS_Store"].map((path) => `Games/${id}/${path}`))
      .concat("Games/Old ROMs/readme.txt", "settings/settings.json")
      .sort(),
  );
  const reported = readFileSync(join(home, ".gamestudio/last-backup"), "utf8").trim();
  expect(Date.parse(reported)).toBeGreaterThan(Date.now() - 60000);

  writeFileSync(join(home, "Games/fox/src/main.ts"), "changed, and longer than before");
  mkdirSync(join(to, "2020-01-01_030000"));
  mkdirSync(join(to, "my own folder"));
  await Bun.sleep(1100);
  expect((await backup()).code).toBe(0);
  const all = readdirSync(to).sort();
  expect(all).toHaveLength(3);
  expect(all).toContain("my own folder");
  expect(all).not.toContain("2020-01-01_030000");
  const second = all.find((name) => name.startsWith("20") && name !== first)!;
  const at = (copy: string, path: string) => statSync(join(to, copy, "Games/fox", path));
  expect(at(second, "assets/files/hero.png").ino).toBe(at(first!, "assets/files/hero.png").ino);
  expect(at(second, "src/main.ts").ino).not.toBe(at(first!, "src/main.ts").ino);
  expect(readFileSync(join(to, first!, "Games/fox/src/main.ts"), "utf8")).toBe("fox src/main.ts");
  for (const path of files(to)) expect(readFileSync(join(to, path), "utf8")).not.toContain(SECRET);

  // A run that fails reports nothing and leaves nothing that looks like a backup.
  rmSync(join(home, ".gamestudio/last-backup"));
  rmSync(join(home, ".gamestudio/settings.json"));
  expect((await backup()).code).not.toBe(0);
  expect(existsSync(join(home, ".gamestudio/last-backup"))).toBe(false);
  expect(readdirSync(to).filter((name) => /^20.{15}$/.test(name))).toHaveLength(2);
}, 60000);
