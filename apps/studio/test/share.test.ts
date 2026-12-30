import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { serveGame, shareOn } from "@studio/playtest";
import { serveStudio } from "../src/server.ts";
import { openStudio } from "./browser.ts";
import { studioFixture } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
// This computer's other local address stands in for its Tailscale one.
const share = { name: "studio.test", address: "::1" };
const ask = (port: number, host: string, path = "/", headers = {}) =>
  fetch(`http://[::1]:${port}${path}`, { headers: { host: `${host}:${port}`, ...headers } });

test("the studio answers at the shared name only, and still needs its link", async () => {
  const made = await studioFixture();
  ends.push(made.stop);
  await expect(fetch(`http://[::1]:${made.server.port}/`)).rejects.toThrow();
  expect(made.server.shared).toBeNull();

  const server = serveStudio(made.studio, join(made.folder, "ui"), { share });
  ends.push(server.stop);
  expect(server.shared).toBe(`http://studio.test:${server.port}/#${server.token}`);
  const page = await ask(server.port, "studio.test");
  expect(page.status).toBe(200);
  expect(page.headers.get("content-security-policy")).toContain("frame-src http://studio.test:*;");
  expect((await ask(server.port, "evil.test")).status).toBe(403);
  expect((await ask(server.port, "studio.test", "/api/state")).status).toBe(401);
  const token = { "x-studio-token": server.token };
  expect((await ask(server.port, "studio.test", "/api/state", token)).status).toBe(200);
  expect((await ask(server.port, "studio.test", "/api/state", { ...token, origin: "http://evil.test" })).status).toBe(403);
  expect((await fetch(`http://127.0.0.1:${server.port}/`)).status).toBe(200);
});

test("a game is served at the shared name, in its sandbox", async () => {
  const game = serveGame(() => import.meta.dir, { share, sandbox: true });
  ends.push(game.stop);
  const file = await ask(game.port, "studio.test", "/share.test.ts");
  expect(file.status).toBe(200);
  expect(file.headers.get("content-security-policy")).toContain("sandbox allow-scripts");
  // Safari does not count a sandboxed game's files as 'self', so their address must be named.
  expect(file.headers.get("content-security-policy")).toMatch(/script-src 'self' http:\/\/[^ ]+:\d+ /);
  expect((await ask(game.port, "evil.test", "/share.test.ts")).status).toBe(403);
});

test("only this computer's own Tailscale address can be shared", async () => {
  for (const name of ["0.0.0.0", "127.0.0.1", "localhost", "192.168.1.5", "100.64.0.1", "8.8.8.8", "no-such-name.invalid"])
    await expect(shareOn(name)).rejects.toThrow("not this computer's Tailscale address");
});

test("a game plays when the studio is opened under another name", async () => {
  const made = await studioFixture();
  ends.push(made.stop);
  const { id } = (await (await made.call("/api/projects", { description: "A fox", name: "Fox" })).json()) as { id: string };
  const project = await made.studio.project(id);
  while (project.isBusy) await Bun.sleep(100);
  const view = await openStudio(made.server.url.replace("127.0.0.1", "localhost"));
  ends.push(() => view.page.close());
  await view.click("Fox");
  await view.until("the game", "document.querySelector('iframe')?.src.startsWith('http://localhost:')");
  expect((await fetch(await view.page.evaluate<string>("document.querySelector('iframe').src"))).status).toBe(200);
  // As on an iPhone, where a page cannot ask for the full screen.
  await view.page.evaluate("void (window.game = document.querySelector('iframe'), Element.prototype.requestFullscreen = undefined)");
  const fills = "(({ width, height }) => width === innerWidth && height === innerHeight)(window.game.getBoundingClientRect())";
  await view.click("Full screen");
  await view.until("the game to fill the page", fills);
  await view.click("✕");
  await view.until("the game back in its place", `!${fills}`);
  // The same game went on, it did not start again.
  expect(await view.page.evaluate<boolean>("window.game === document.querySelector('iframe')")).toBe(true);
  expect(view.errors).toEqual([]);
}, 240000);

test("the WanGP status follows the computer going away and coming back", async () => {
  const made = await studioFixture({ hostSeconds: 0.1 });
  ends.push(made.stop);
  await made.call("/api/host", { address: "http://127.0.0.1:7860" });
  const ready = () => made.studio.state().host?.health?.ready;
  const until = async (wanted: boolean) => {
    for (let left = 50; ready() !== wanted && left; left--) await Bun.sleep(100);
    expect(ready()).toBe(wanted);
  };
  await until(true);
  made.provider.offline = true;
  await until(false);
  expect(made.studio.state().host?.health?.reason).toContain("does not answer");
  made.provider.offline = false;
  await until(true);
});

test("a bookmark of the bare address works once the browser has opened the link", async () => {
  const made = await studioFixture();
  ends.push(made.stop);
  const view = await openStudio(made.server.url);
  ends.push(() => view.page.close());
  const name = "document.querySelector('nav.top')";
  await view.until("the studio", name);
  expect(await view.page.evaluate<string>("location.hash")).toBe("");
  // What a new tab starts with.
  await view.page.evaluate("void (sessionStorage.clear(), window.old = true, location.reload())");
  await view.until("the studio again", `!window.old && ${name}`);
  expect(await view.text()).not.toContain("from its own link");
  // The link opened over the page that refused, and the link pasted into it.
  const refused = async () => {
    await view.page.evaluate("void (localStorage.clear(), location.reload())");
    await view.see("from its own link");
  };
  await refused();
  await view.page.evaluate(`void (location.href = ${JSON.stringify(made.server.url)})`);
  await view.until("the studio from the link", "document.querySelector('nav.top')");
  await refused();
  await view.fill("input[name=link]", made.server.url);
  await view.click("Open the studio");
  await view.until("the studio from the pasted link", "document.querySelector('nav.top')");
}, 60000);
