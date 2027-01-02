import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openStudio } from "./browser.ts";
import { modStudio } from "./mod-setup.ts";

const ends: (() => unknown)[] = [];
let made: Awaited<ReturnType<typeof modStudio>>;
let id: string;
beforeEach(async () => {
  made = await modStudio();
  ends.push(
    () => made.clean(),
    () => made.stop(),
  );
  id = await made.mod();
}, 30000);
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const live = async () => (await made.ask(`projects/${id}`)).body.mod.live;
const until = async (phase: string) => {
  for (const end = Date.now() + 10000; (await live())?.phase !== phase; await Bun.sleep(20))
    if (Date.now() > end) throw new Error(`Waited for ${phase}: ${JSON.stringify(await live())}`);
  return live();
};
const at = (path: string) => `http://127.0.0.1:${made.server.port}${path}`;

test("the game is only found under its own secret address", async () => {
  expect((await fetch(at("/live/"))).status).toBe(404);
  expect((await made.ask(`projects/${id}/play`, {})).status).toBe(200);
  const { path } = await until("playing");
  expect(path).toMatch(/^\/live\/[\w-]{32}\/$/);

  const shown = await fetch(at(path));
  expect(shown.status).toBe(200);
  expect(await shown.text()).toContain("overlayInput");
  // Only the studio may show it, and it can reach nothing else.
  expect(shown.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
  expect(shown.headers.get("content-security-policy")).toContain("connect-src 'self'");
  expect(shown.headers.get("x-from-the-screen")).toBeNull();

  const wrong = `/live/${"x".repeat(32)}/`;
  const before = made.workshop.screen.asked.length;
  expect((await fetch(at(wrong))).status).toBe(404);
  expect((await fetch(at(`${wrong}socket`), { headers: { upgrade: "websocket", connection: "upgrade" } })).status).toBe(404);
  expect((await fetch(at(path), { method: "POST" })).status).toBe(404);
  expect((await fetch(at(path), { headers: { origin: "https://example.org" } })).status).toBe(403);
  expect(made.workshop.screen.asked).toHaveLength(before);
  // Without the studio's key nobody learns the address, starts a game or stops it.
  for (const [route, method] of [
    [`/api/projects/${id}`, "GET"],
    [`/api/projects/${id}/play`, "POST"],
    [`/api/projects/${id}/play/stop`, "POST"],
  ])
    expect((await fetch(at(route!), { method })).status).toBe(401);

  await made.ask(`projects/${id}/play/stop`, {});
  await until("stopped");
  expect((await fetch(at(path))).status).toBe(404);
}, 30000);

test("input and picture go through the studio, and letting go of the mouse pauses the game", async () => {
  await made.ask(`projects/${id}/play`, {});
  const { path } = await until("playing");
  const socket = new WebSocket(at(`${path}socket`).replace("http", "ws"));
  const got: string[] = [];
  socket.onmessage = ({ data }) => void got.push(String(data));
  await new Promise((done) => (socket.onopen = done));
  const { heard } = made.workshop.screen;
  const say = async (...messages: string[]) => {
    for (const one of messages) socket.send(one);
    while (!got.includes(`heard ${messages.at(-1)}`)) await Bun.sleep(5);
    await Bun.sleep(30);
  };
  await say("p,1", "m2,5,0,0,0", "p,0");
  expect(heard).toEqual(["p,1", "m2,5,0,0,0", "p,0", "kd,65307", "ku,65307"]);
  // Where the browser passes Escape on, the game gets it once.
  heard.length = 0;
  got.length = 0;
  await say("kd,65307", "ku,65307", "p,0");
  expect(heard).toEqual(["kd,65307", "ku,65307", "p,0"]);

  const closed = new Promise((done) => (socket.onclose = done));
  await made.ask(`projects/${id}/play/stop`, {});
  await closed;
}, 30000);

test("a change that passes restarts the game, one that fails leaves it alone", async () => {
  await made.ask(`projects/${id}/play`, {});
  await until("playing");
  const { games } = made.workshop.screen;
  await made.ask(`projects/${id}/ask`, { text: "Make it louder" });
  while (!(await made.settled(id)) || games.length < 2) await Bun.sleep(20);
  await until("playing");
  expect(games).toHaveLength(2);
  expect(games[0]!.stops).toBeGreaterThan(0);

  made.workshop.gradle.server = { code: 1, log: "GAME TESTS COMPLETE\nwhistle failed!" };
  await made.ask(`projects/${id}/ask`, { text: "Break it" });
  await made.settled(id);
  expect(games).toHaveLength(2);
  expect(games[1]!.stops).toBe(0);
  expect((await live()).phase).toBe("playing");
}, 30000);

test("nothing is played without the tools, in a web game, or while the studio is about to restart", async () => {
  made.workshop.playable = false;
  expect((await made.ask(`projects/${id}/play`, {})).body.error).toContain("not set up yet");
  made.workshop.playable = true;
  await made.studio.drain(0);
  expect((await made.ask(`projects/${id}/play`, {})).body.error).toContain("about to restart");
  // Stopping always works.
  expect((await made.ask(`projects/${id}/play/stop`, {})).status).toBe(200);
  made.studio.cancelDrain();
  const web = await made.studio.create({ description: "A fox in a forest" });
  await made.settled(web.id);
  expect((await made.ask(`projects/${web.id}/play`, {})).body.error).toContain("Only a Minecraft mod");
  expect(made.workshop.screen.games).toHaveLength(0);
}, 60000);

const open = async (size?: { width: number; height: number }) => {
  const user = await openStudio(made.server.url, size);
  ends.push(() => user.page.close());
  await user.click("Fox whistle");
  await user.see("Play it here");
  return user;
};
const world = () => join(made.folder, "Games", id, ".studio/play/saves/world");

test("a person plays in the Play tab, gets the mouse back, and starts a fresh world", async () => {
  const user = await open();
  const { page } = user;
  await user.picture("live-before");
  made.workshop.screen.joins = false;
  await user.click("Play", "[data-test=live-play]");
  await user.see("Starting Minecraft");
  await user.picture("live-starting");
  while (!made.workshop.screen.games.length) await Bun.sleep(20);
  made.workshop.screen.games[0]!.join();
  await user.until("the cover", "document.querySelector('[data-test=live-hold]')");
  const inside = "document.querySelector('.live iframe').contentDocument";
  await user.until("the screen", `${inside}?.getElementById('overlayInput')`);
  await user.picture("live-cover");
  // Until the click nothing reaches the game.
  const { heard } = made.workshop.screen;
  expect(heard).toEqual([]);

  const middle = await page.evaluate<{ x: number; y: number }>(
    "(() => { const at = document.querySelector('.live').getBoundingClientRect(); return { x: at.x + at.width / 2, y: at.y + at.height / 2 }; })()",
  );
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", { type, ...middle, button: "left", clickCount: 1 });
  await user.until("the mouse in the game", `${inside}.pointerLockElement?.id === 'overlayInput'`);
  await user.until("no cover", "!document.querySelector('.live .cover')");
  await page.key("KeyW", "down");
  await page.key("KeyW", "up");
  for (let i = 0; i < 100 && !heard.includes("kd,KeyW"); i++) await Bun.sleep(20);
  expect(heard).toContain("p,1");
  expect(heard).toContain("kd,KeyW");
  await user.picture("live-playing");

  await page.evaluate(`${inside}.exitPointerLock()`);
  await user.until("the cover again", "document.querySelector('[data-test=live-hold]')");
  expect(await page.evaluate<string>("document.activeElement.tagName")).not.toBe("IFRAME");
  for (let i = 0; i < 100 && !heard.includes("ku,65307"); i++) await Bun.sleep(20);
  expect(heard.slice(-2)).toEqual(["kd,65307", "ku,65307"]);

  // Looking at another tab doesn't load the game again.
  await page.evaluate("document.querySelector('.live iframe').contentWindow.stays = true");
  await user.click("Preview", "[role=tablist]");
  await user.until("the preview", "document.querySelector('[data-test=mod-preview]')");
  expect(await page.evaluate<boolean>("document.querySelector('.live').checkVisibility()")).toBe(false);
  await user.click("Play", "[role=tablist]");
  await user.until("the game", "document.querySelector('.live').checkVisibility()");
  expect(await page.evaluate<boolean>("document.querySelector('.live iframe').contentWindow.stays")).toBe(true);

  writeFileSync(join(world(), "house"), "built");
  await user.click("Fresh world");
  await user.see("can't be undone");
  await user.picture("live-fresh");
  await user.click("Keep my world");
  expect(existsSync(join(world(), "house"))).toBe(true);
  await user.click("Fresh world");
  await user.click("Delete it and start a new world");
  while (made.workshop.screen.games.length < 2) await Bun.sleep(20);
  expect(existsSync(join(world(), "house"))).toBe(false);
  await user.see("Restarting Minecraft");
  await user.picture("live-restarting");
  made.workshop.screen.games[1]!.join();
  await user.until("the cover", "document.querySelector('[data-test=live-hold]')");
  await user.click("Stop", "[data-test=live-play]");
  await user.until("the button to play", "document.querySelector('[data-test=live-play] button.main')");
  expect(made.workshop.screen.now).toBe(0);
  expect(user.errors).toEqual([]);
}, 60000);

test("the full screen shows the whole game as large as its shape allows, and one click is enough to play", async () => {
  const user = await open();
  const { page } = user;
  await user.click("Play", "[data-test=live-play]");
  const inside = "document.querySelector('.live iframe').contentDocument";
  await user.until("the cover", "document.querySelector('[data-test=live-hold]')");
  await user.until("the screen", `${inside}?.getElementById('overlayInput')?.style.width`);
  const places = () =>
    page.evaluate<{ room: number[]; picture: number[]; surface: number[] }>(`(() => {
      const page = ${inside};
      const at = (id) => { const { x, y, width, height } = page.getElementById(id).getBoundingClientRect(); return [x, y, width, height].map(Math.round); };
      return { room: [page.defaultView.innerWidth, page.defaultView.innerHeight], picture: at("videoCanvas"), surface: at("overlayInput") };
    })()`);
  const before = await places();
  // A real click, and the only one: a browser gives the mouse for nothing less.
  const button = await page.evaluate<{ x: number; y: number }>(`(() => {
    const found = [...document.querySelectorAll("[data-test=live-play] button")].find((one) => one.innerText === "Full screen");
    found.scrollIntoView({ block: "nearest" });
    const at = found.getBoundingClientRect();
    return { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  })()`);
  await page.click(button.x, button.y);
  await user.until("the full screen", "document.fullscreenElement?.matches('.live')");
  await user.until("a larger room", `${inside}.defaultView.innerWidth > ${before.room[0]}`);
  const { room, picture, surface } = await places();
  const [wide, high] = room as [number, number];
  const width = Math.round(Math.min(wide, (high * 16) / 9));
  const height = Math.round(Math.min(high, (wide * 9) / 16));
  expect(picture[2]).toBe(width);
  expect(picture[3]).toBe(height);
  expect(Math.abs(picture[0]! - (wide - width) / 2)).toBeLessThanOrEqual(1);
  expect(Math.abs(picture[1]! - (high - height) / 2)).toBeLessThanOrEqual(1);
  expect(surface).toEqual(picture);
  await user.until("the mouse in the full screen", `${inside}.pointerLockElement?.id === 'overlayInput'`);
  await user.picture("live-full-screen");
  await page.evaluate("document.exitFullscreen()");
  await page.evaluate(`${inside}.exitPointerLock()`);
  await user.until("the cover after the full screen", "document.querySelector('[data-test=live-hold]')");
  expect((await places()).picture).toEqual(before.picture);
  expect(user.errors).toEqual([]);
}, 60000);

test("a second tab leaves the game where it is until the user moves it there", async () => {
  const one = await open();
  await one.click("Play", "[data-test=live-play]");
  await one.until("the game", "document.querySelector('.live iframe')");
  const two = await open();
  await two.see("This game is open in another tab");
  await two.picture("live-elsewhere");
  // Longer than a new tab takes a game that no tab shows.
  await Bun.sleep(3500);
  expect(await two.page.evaluate<boolean>("Boolean(document.querySelector('.live'))")).toBe(false);
  expect(await one.page.evaluate<boolean>("Boolean(document.querySelector('.live iframe'))")).toBe(true);

  await two.click("Play here");
  await two.until("the game", "document.querySelector('.live iframe')");
  await one.see("This game is open in another tab");
  await one.until("no game", "!document.querySelector('.live')");
  expect(made.workshop.screen.games).toHaveLength(1);

  // Loading the page again keeps the game in that tab, and closing it lets go.
  await two.page.evaluate("location.reload()");
  await Bun.sleep(500);
  await two.until("the game again", "document.querySelector('.live iframe')");
  await one.see("This game is open in another tab");
  await two.page.evaluate("location.href = 'about:blank'");
  await one.see("no tab shows it");
  await one.click("Play here");
  await one.until("the game", "document.querySelector('.live iframe')");
  expect([...one.errors, ...two.errors]).toEqual([]);
}, 60000);

test("a crash shows its reason on a phone too, and goes to the agent when the user asks", async () => {
  const user = await open({ width: 390, height: 844 });
  await user.click("Play", "[data-test=live-play]");
  await user.until("the cover", "document.querySelector('[data-test=live-hold]')");
  await user.picture("live-phone");
  const before = made.agent.prompts.length;
  made.workshop.screen.games[0]!.end(1, "java.lang.NullPointerException: no fox\n\tat knot//fox.Whistle.use(Whistle.java:42)\n");
  await user.see("The game crashed.");
  await user.see("Whistle.java:42");
  await user.picture("live-crash-phone");
  expect(
    await user.page.evaluate<number>("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
  ).toBeLessThanOrEqual(0);
  expect(made.agent.prompts).toHaveLength(before);
  await user.click("Ask the agent to fix it");
  await made.settled(id);
  while (made.agent.prompts.length === before) await Bun.sleep(20);
  expect(made.agent.prompts.at(-1)).toContain("java.lang.NullPointerException: no fox");
  expect(user.errors).toEqual([]);
}, 60000);

test("tools without the player ask before they download it, and the rest of the tab stays", async () => {
  made.workshop.playable = false;
  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("Fox whistle");
  await user.see("Play mods in the browser");
  await user.see("Download the mod");
  expect(await user.text()).toContain("48 MB to download");
  expect(made.workshop.setups).toBe(0);
  await user.picture("live-setup");
  await user.click("Download and set up");
  await user.see("Play it here");
  expect(made.workshop.setups).toBe(1);
}, 60000);
