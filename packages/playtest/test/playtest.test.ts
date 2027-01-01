import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findChrome, Page, playtest, serveGame } from "../src/index.ts";

const fixture = (name: string) => join(import.meta.dir, "fixtures", name);
const out = mkdtempSync(join(tmpdir(), "playtest-out-"));
afterAll(() => rmSync(out, { recursive: true, force: true }));

test("a working game passes, with screenshots and the state its keys changed", async () => {
  const report = await playtest(fixture("working"), { out, minFps: 20 });
  expect(report).toMatchObject({ ok: true, problems: [], responded: ["player.x"] });
  expect(readFileSync(report.screenshots[1]!).subarray(1, 4).toString()).toBe("PNG");
}, 60000);

for (const [name, problem] of [
  ["throws", "missingFunction is not defined"],
  ["missing-file", "gone.png is missing"],
  ["deaf", "Nothing in the game's state changed"],
  ["frozen", "stopped responding"],
  ["slow", "frames per second"],
  ["no-game", "never offered window.__studio.state()"],
] as const)
  test(`a game that fails: ${name}`, async () => {
    const report = await playtest(fixture(name), { loadSeconds: 3, minFps: 20 });
    expect(report.ok).toBe(false);
    expect(report.problems.join("\n")).toContain(problem);
  }, 60000);

test("a hostile game in the preview can't reach the studio, its storage or the render host", async () => {
  const hits: string[] = [];
  const game = serveGame(() => fixture("hostile"), { sandbox: true });
  const studio = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, server) {
      const { pathname } = new URL(request.url);
      if (pathname === "/studio")
        return new Response(
          `<title>studio</title><script>addEventListener("message", (event) => (window.results = event.data.results))</script><iframe sandbox="allow-scripts allow-pointer-lock" src="${game.url}?studio=http://127.0.0.1:${server.port}"></iframe>`,
          { headers: { "content-type": "text/html" } },
        );
      hits.push(`${request.method} ${pathname}`);
      return server.upgrade(request) ? undefined : new Response("reached", { headers: { "access-control-allow-origin": "*" } });
    },
    websocket: { message() {} },
  });
  const page = await Page.open(findChrome()!);
  try {
    await page.send("Page.navigate", { url: `http://127.0.0.1:${studio.port}/studio` });
    let results: Record<string, string> | null = null;
    for (let i = 0; i < 150 && !results; i++) {
      await Bun.sleep(100);
      results = await page.evaluate("window.results ?? null");
    }
    expect(Object.keys(results!)).toHaveLength(11);
    expect(Object.entries(results!).filter(([, result]) => result !== "refused")).toEqual([]);
    expect(hits.filter((hit) => !hit.endsWith("favicon.ico"))).toEqual([]);
    expect(await page.evaluate<string>("document.title")).toBe("studio");
  } finally {
    await page.close();
    studio.stop(true);
    game.stop();
  }
}, 60000);

test("the game server stays inside its folder and answers only to its own address", async () => {
  const folder = mkdtempSync(join(tmpdir(), "serve-"));
  writeFileSync(join(folder, "index.html"), "game");
  symlinkSync("/etc/hosts", join(folder, "link.txt"));
  const server = serveGame(() => folder);
  const status = async (path: string, init?: RequestInit) => (await fetch(server.url + path, init)).status;
  expect(await status("")).toBe(200);
  expect(await status("%2e%2e%2f%2e%2e%2fetc%2fhosts")).toBe(404);
  expect(await status("link.txt")).toBe(404);
  expect(await status("", { headers: { host: "evil.example" } })).toBe(403);
  expect(await status("", { method: "POST" })).toBe(405);
  server.stop();
  rmSync(folder, { recursive: true });
});

test.skipIf(process.platform === "win32")(
  "the hidden browser and its profile go away when the program that opened it is killed",
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "orphan-"));
    const script = `import { findChrome, Page } from ${JSON.stringify(join(import.meta.dir, "../src/index.ts"))};
      await Page.open(findChrome()!);
      console.log("open");
      setInterval(() => {}, 1000);`;
    const runner = Bun.spawn([process.execPath, "-e", script], { env: { ...process.env, TMPDIR: folder }, stdout: "pipe" });
    const running = async () =>
      (await new Response(Bun.spawn(["ps", "-Ao", "command"]).stdout).text()).includes(`--user-data-dir=${folder}`);
    // On Linux Chrome also leaves a small folder of its own here, so only the profile counts.
    const profiles = () => readdirSync(folder).filter((name) => name.startsWith("playtest-"));
    try {
      await runner.stdout.getReader().read();
      expect(await running()).toBe(true);
      expect(profiles()).toHaveLength(1);
      runner.kill("SIGKILL");
      for (let i = 0; i < 100 && ((await running()) || profiles().length); i++) await Bun.sleep(100);
      expect(await running()).toBe(false);
      expect(profiles()).toEqual([]);
    } finally {
      runner.kill("SIGKILL");
      rmSync(folder, { recursive: true, force: true });
    }
  },
  60000,
);
