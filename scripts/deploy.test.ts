/** Deploys to a stand-in: a folder as the other computer's home, a fake systemctl, and a small server as the studio. */
import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import info from "../apps/studio/package.json";
import { type Deploy, deploy } from "./deploy.ts";
import { type Remote, run } from "./remote.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
const KEY = "the-link-key-of-the-stand-in";

function computer() {
  const home = mkdtempSync(join(tmpdir(), "deploy-home-"));
  const folder = join(home, "game-studio");
  for (const path of ["game-studio/releases", ".gamestudio", ".config/systemd/user", "bin"])
    mkdirSync(join(home, path), { recursive: true });
  writeFileSync(join(home, ".gamestudio/link-key"), KEY);
  writeFileSync(join(home, ".config/systemd/user/game-studio.service"), "");
  const studio = { running: false, hangs: false, busy: 0, draining: false, asked: [] as string[], restarts: [] as string[] };
  const current = () => {
    try {
      return basename(readlinkSync(join(folder, "current")));
    } catch {
      return "";
    }
  };
  const inside = (name: string) => {
    const path = join(folder, "current", name);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/systemctl/")) {
        const what = pathname.split("/").pop()!;
        if (what === "is-active") return new Response(null, { status: studio.running ? 200 : 500 });
        studio.running = what === "restart";
        studio.draining = false;
        studio.hangs = false;
        studio.restarts.push(what === "restart" ? current() : what);
        return new Response();
      }
      if (!studio.running || studio.hangs || inside("broken")) return new Response("", { status: 503 });
      if (pathname === "/health") return Response.json({ ok: true, version: "1", commit: inside("commit"), idle: !studio.busy });
      if (request.headers.get("x-studio-token") !== KEY) return Response.json({ error: "locked" }, { status: 401 });
      studio.asked.push(pathname);
      studio.draining = pathname === "/api/drain";
      if (!studio.draining) return Response.json({});
      const { seconds } = (await request.json()) as { seconds: number };
      // Each question answers a little later, with one thing less to wait for.
      if (studio.busy) await Bun.sleep(Math.min(seconds * 1000, 50));
      const games = studio.busy ? [{ name: "Fox", doing: "Testing" }] : [];
      if (studio.busy) studio.busy--;
      return Response.json({ idle: !games.length, busy: games.length, games });
    },
  });
  ends.push(() => server.stop(true));
  // `systemctl --user <what> ... game-studio`
  writeFileSync(
    join(home, "bin/systemctl"),
    `#!/bin/sh\n[ "$1" = --user ] || exit 9\nexec curl -sf http://127.0.0.1:${server.port}/systemctl/$2\n`,
    { mode: 0o755 },
  );
  const sent: string[] = [];
  const remote: Remote = (script, input) => {
    sent.push(script);
    return run(["env", `HOME=${home}`, `PATH=${home}/bin:${process.env.PATH}`, "sh", "-c", script], input);
  };
  return { home, releases: join(folder, "releases"), studio, current, inside, remote, sent, port: server.port! };
}

/** A checkout whose main branch is on its origin. */
async function checkout() {
  const base = mkdtempSync(join(tmpdir(), "deploy-top-"));
  const top = join(base, "top");
  const git = async (...args: string[]) => {
    const done = await run(["git", "-C", top, "-c", "user.name=T", "-c", "user.email=t@example.test", ...args]);
    if (done.code) throw new Error(done.err);
    return done.out;
  };
  mkdirSync(join(top, "apps"), { recursive: true });
  await run(["git", "init", "-q", "--bare", "-b", "main", join(base, "origin")]);
  await run(["git", "init", "-q", "-b", "main", top]);
  await git("remote", "add", "origin", join(base, "origin"));
  let n = 0;
  const commit = async ({ push = true } = {}) => {
    writeFileSync(join(top, "apps/code.ts"), String(++n));
    await git("add", ".");
    await git("commit", "-qm", `Change ${n}`);
    if (push) await git("push", "-q", "origin", "main");
    return git("rev-parse", "HEAD");
  };
  return { top, git, commit };
}

async function setUp() {
  const there = computer();
  const here = await checkout();
  const first = await here.commit();
  const said: string[] = [];
  let broken = false;
  const options: Deploy = {
    top: here.top,
    remote: there.remote,
    port: there.port,
    healthSeconds: 0.5,
    askSeconds: 0.05,
    say: (text) => said.push(text),
    async pack() {
      const folder = mkdtempSync(join(tmpdir(), "deploy-pack-"));
      mkdirSync(join(folder, "studio"));
      writeFileSync(join(folder, "studio/game-studio"), "", { mode: 0o755 });
      writeFileSync(join(folder, "studio/commit"), await here.git("rev-parse", "HEAD"));
      if (broken) writeFileSync(join(folder, "studio/broken"), "yes");
      await run(["tar", "-czf", join(folder, "studio.tar.gz"), "-C", folder, "studio"]);
      return Bun.file(join(folder, "studio.tar.gz"));
    },
  };
  return {
    ...there,
    ...here,
    first,
    said,
    go: (more: Partial<Deploy> = {}) => deploy({ ...options, ...more }),
    breakNext: () => {
      broken = true;
    },
  };
}
const named = (commit: string) => `${info.version}-${commit.slice(0, 7)}`;

test("the first deploy starts the studio, and the next one replaces it once it is idle", async () => {
  const made = await setUp();
  expect(await made.go()).toBe(named(made.first));
  expect(made.current()).toBe(named(made.first));
  expect(Date.parse(made.inside("installed").trim())).toBeGreaterThan(Date.now() - 60000);
  // Nothing was running, so nothing was asked.
  expect(made.studio.asked).toEqual([]);
  await made.go();
  expect(made.said.at(-1)).toContain("already running");
  expect(made.studio.restarts).toHaveLength(1);

  const second = await made.commit();
  made.studio.busy = 3;
  await made.go();
  expect(made.said).toContain("Waiting for Fox (Testing)");
  expect(made.said.filter((text) => text.startsWith("Waiting"))).toHaveLength(1);
  expect(made.studio.asked.length).toBeGreaterThan(3);
  expect(made.studio.restarts).toEqual([named(made.first), named(second)]);
  // The key is only named by its file, never written out.
  expect([...made.sent, ...made.said].join("\n")).not.toContain(KEY);
}, 30000);

test("changed files or an unmerged commit are refused before anything is touched", async () => {
  const made = await setUp();
  writeFileSync(join(made.top, "apps/code.ts"), "changed");
  writeFileSync(join(made.top, "apps/new.ts"), "new");
  const refused = await made.go().catch((error: Error) => error.message);
  expect(refused).toContain("not committed");
  expect(refused).toContain("apps/code.ts");
  expect(refused).toContain("apps/new.ts");
  await made.commit({ push: false });
  expect(made.go()).rejects.toThrow("not on origin/main");
  await made.go().catch(() => {});
  expect(made.sent).toEqual([]);
  // Changes elsewhere, such as notes, don't matter, and a branch can be tried on purpose.
  writeFileSync(join(made.top, "notes.md"), "x");
  await made.go({ anyCommit: true });
  expect(made.studio.restarts).toHaveLength(1);
}, 30000);

test("a studio that stays busy is left alone, and takes work again", async () => {
  const made = await setUp();
  await made.go();
  await made.commit();
  made.studio.busy = 10000;
  const refused = await made.go({ waitSeconds: 0.4 }).catch((error: Error) => error.message);
  expect(refused).toContain("still busy, so nothing was changed: Fox (Testing)");
  expect(made.studio.asked.at(-1)).toBe("/api/drain/cancel");
  expect(made.studio.draining).toBe(false);
  expect(made.current()).toBe(named(made.first));
  expect(made.studio.restarts).toHaveLength(1);
  expect(readdirSync(made.releases)).toEqual([named(made.first)]);
}, 30000);

test("a forced deploy does not wait", async () => {
  const made = await setUp();
  await made.go();
  const second = await made.commit();
  made.studio.busy = 10000;
  await made.go({ force: true });
  expect(made.studio.asked).toEqual([]);
  expect(made.current()).toBe(named(second));
}, 30000);

test("a studio that runs but does not answer is only replaced by force", async () => {
  const made = await setUp();
  await made.go();
  await made.commit();
  made.studio.hangs = true;
  expect(await made.go().catch((error: Error) => error.message)).toContain("can't say whether it is busy");
  expect(made.studio.restarts).toHaveLength(1);
  await made.go({ force: true });
  expect(made.studio.restarts).toHaveLength(2);
}, 30000);

test("a version that does not answer is replaced by the one before", async () => {
  const made = await setUp();
  await made.go();
  const second = await made.commit();
  made.breakNext();
  const failed = await made.go().catch((error: Error) => error.message);
  expect(failed).toContain(`${named(second)} did not start`);
  expect(failed).toContain(`${named(made.first)} is running again.`);
  expect(made.current()).toBe(named(made.first));
  expect(made.studio.restarts).toEqual([made.first, second, made.first].map(named));
}, 30000);

test("a first version that does not answer is stopped, and a computer without the service is refused", async () => {
  const made = await setUp();
  made.breakNext();
  expect(await made.go().catch((error: Error) => error.message)).toContain("no earlier version");
  expect(made.studio.running).toBe(false);
  await run(["rm", join(made.home, ".config/systemd/user/game-studio.service")]);
  expect(await made.go().catch((error: Error) => error.message)).toContain("install-service.sh");
}, 30000);

test("five versions are kept, the newest ones", async () => {
  const made = await setUp();
  const names: string[] = [];
  for (let n = 0; n < 7; n++) {
    names.push(await made.go());
    // File times are too coarse to tell deploys this close apart.
    const at = Date.now() / 1000 - 1000 + n;
    utimesSync(join(made.releases, names.at(-1)!), at, at);
    await made.commit();
  }
  expect(readdirSync(made.releases).sort()).toEqual(names.slice(-5).sort());
}, 60000);
