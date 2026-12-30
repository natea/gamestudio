import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspect, openProject } from "@studio/core";
import { ItchPage } from "@studio/itch-page";
import { png } from "../../../packages/core/test/samples.ts";
import { type FakeGame, fakeItch } from "../../../packages/itch-page/test/fake-itch.ts";
import { openStudio } from "./browser.ts";
import { edit, studioFixture } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const TEXT = {
  short: "Sneak past the owl",
  description: "A fox & an **owl**.\n\n## How to play\n\n- Move: arrow keys",
  genre: "Puzzle",
  tags: ["cute", "stealth"],
};
const write = (root: string, text: object = TEXT) => {
  mkdirSync(join(root, "store"), { recursive: true });
  writeFileSync(join(root, "store/page.json"), JSON.stringify(text));
};
const moments = (root: string) =>
  edit(root, "src/main.ts", (text) =>
    text.replace(
      "  __studio: {",
      `  __studio: {
    moments: [
      { name: "Top corner", show() { (game.scene.getScene("play") as Play).player.setPosition(200, 150); } },
      { name: "Broken", show() { throw new Error("no such place"); } },
      { name: "Far side", async show() { (game.scene.getScene("play") as Play).player.setPosition(1000, 600); } },
    ],`,
    ),
  );

async function fixture(page: Partial<FakeGame> = {}) {
  const site = fakeItch(page);
  ends.push(site.stop);
  site.habits.signedIn = true;
  const folder = join(process.env.TMPDIR ?? "/tmp", `studio-page-${crypto.randomUUID()}`);
  mkdirSync(folder, { recursive: true });
  const itch = new ItchPage({ profile: join(folder, "home", "itch-browser"), origin: site.origin, headless: true });
  const made = await studioFixture({ itch, folder });
  ends.push(made.clean, made.stop);
  const { id } = (await (await made.call("/api/projects", { description: "A fox", name: "Fox" })).json()) as { id: string };
  const project = await made.studio.project(id);
  const idle = async () => {
    // A request and the pictures after it are two pieces of work.
    for (let quiet = 0; quiet < 3; await Bun.sleep(100)) quiet = project.isBusy ? 0 : quiet + 1;
  };
  await idle();
  const call = async (path: string, body: object = {}) => {
    const response = await made.call(`/api/projects/${id}/${path}`, body);
    return { status: response.status, body: (await response.json()) as { error?: string } };
  };
  return { ...made, site, id, project, root: project.root, idle, send: call, page: async () => (await project.state()).page };
}

test("the agent's text and moments become a page, and the user's words are not replaced", async () => {
  const { agent, project, root, idle, send, page } = await fixture();
  agent.next = ({ root }) => {
    write(root);
    moments(root);
  };
  expect((await send("page/write")).status).toBe(200);
  await idle();
  const first = await page();
  expect(agent.prompts.at(-1)).toContain("store/page.json");
  expect(first.text).toEqual(TEXT);
  expect(existsSync(join(root, "store"))).toBe(false);
  expect(first.pictures.map((one) => [one.name, one.from])).toEqual([
    ["Top corner", "moment"],
    ["Far side", "moment"],
    ["Cover", "cover"],
  ]);
  expect(first.shots).toHaveLength(2);
  expect(new Set(first.pictures.map((one) => one.hash)).size).toBe(3);
  expect(inspect(readFileSync(project.page.picture(first.shots[0]!)!))).toMatchObject({ width: 1600, height: 900 });
  expect(inspect(readFileSync(project.page.picture(first.cover!)!))).toMatchObject({ width: 630, height: 500 });
  expect((await project.state()).messages.at(-1)?.text).toContain("Broken: ");

  // Not answered yet, so the page can't be sent.
  expect(first.problems).toEqual(["Say whether the words in the game and on this page were written with AI."]);
  expect((await send("page/compare", { target: "me/fox" })).body.error).toContain("written with AI");

  // HTML is refused, whoever writes it.
  expect((await send("page/edit", { description: 'Hi <img src=x onerror="alert(1)">' })).body.error).toContain("can't hold HTML");
  expect((await send("page/edit", { description: "[x](javascript:alert(1))" })).body.error).toContain("https://");
  expect((await send("page/edit", { short: "My own line" })).status).toBe(200);
  agent.next = ({ root }) => write(root, { ...TEXT, short: "Another line", genre: "Action" });
  await send("page/write");
  await idle();
  expect((await page()).text).toMatchObject({ short: "My own line", genre: "Action" });
  expect((await page()).offered).toEqual({ short: "Another line" });
  await send("page/offer", { field: "short", use: true });
  expect(await page()).toMatchObject({ text: { short: "Another line" }, offered: {}, edited: [] });
}, 180000);

test("a bad page from the agent is sent back for repair", async () => {
  const { agent, idle, send, page } = await fixture();
  let tries = 0;
  agent.next = ({ root }) => write(root, ++tries === 1 ? { ...TEXT, description: "<script>alert(1)</script>", genre: "Fun" } : TEXT);
  await send("page/write");
  await idle();
  expect(tries).toBe(2);
  expect(agent.prompts.at(-1)).toContain("can't hold HTML");
  expect(agent.prompts.at(-1)).toContain("Choose a genre");
  expect((await page()).text).toEqual(TEXT);
  // Without moments, the playtest's own pictures are offered.
  expect((await page()).pictures.map((one) => one.from)).toEqual(["playtest", "playtest", "cover"]);
}, 120000);

test("the user's own pictures are checked", async () => {
  const { server, id, page, send } = await fixture();
  const add = async (name: string, data: Uint8Array, cover = false) => {
    const query = new URLSearchParams({ name, ...(cover ? { cover: "yes" } : {}) });
    const response = await fetch(`http://127.0.0.1:${server.port}/api/projects/${id}/picture?${query}`, {
      method: "POST",
      body: data as Uint8Array<ArrayBuffer>,
      headers: { "x-studio-token": server.token },
    });
    return ((await response.json()) as { error?: string }).error;
  };
  expect(await add("shot.png", png())).toBeUndefined();
  expect(await add("small.png", png(), true)).toContain("at least 315 × 250");
  expect(await add("page.png", new TextEncoder().encode("<html>"))).toContain("not supported");
  const [picture] = (await page()).pictures;
  expect(picture).toMatchObject({ name: "shot.png", from: "user" });
  expect((await page()).shots).toEqual([picture!.id]);
  expect((await send("page/edit", { shots: ["../../studio.json"] })).status).toBe(400);
  await send("page/remove", { picture: picture!.id });
  expect(await page()).toMatchObject({ pictures: [], shots: [] });
}, 60000);

test("a change or another name after a release is pointed out, and a new release clears it", async () => {
  const { agent, project, root, idle, send, id } = await fixture();
  const release = async () => (await project.state()).release;
  await project.release();
  expect(await release()).toMatchObject({ old: false, uploaded: null });

  expect((await send("rename", { name: "  " })).status).toBe(400);
  await send("rename", { name: "Fox & <Owl>" });
  expect((await release())?.old).toBe(true);
  expect(openProject(root)).toMatchObject({ id, name: "Fox & <Owl>" });
  expect(project.id).toBe(id);
  expect((await project.state()).disclosure).toContain("AI disclosure for Fox & <Owl>");
  await project.release();
  expect((await release())?.old).toBe(false);
  expect(readFileSync(join(root, "release/credits.html"), "utf8")).toContain("<h1>Fox &#38; &#60;Owl&#62;</h1>");
  expect(readFileSync(join(root, "release/index.html"), "utf8")).toContain("<title>Fox &#38; &#60;Owl&#62;</title>");
  expect(readdirSync(join(root, "release"))).not.toContain("store");

  agent.next = ({ root }) => edit(root, "src/main.ts", (text) => `${text}\n// Changed.\n`);
  await send("ask", { text: "Change it" });
  await idle();
  expect((await release())?.old).toBe(true);
}, 180000);

test("on the screen: write, answer, compare, untick, save", async () => {
  const site = await fixture({ short: "Written on itch.io" });
  const { agent, server, site: itch, id, home } = site;
  agent.next = ({ root }) => {
    write(root);
    moments(root);
  };
  const view = await openStudio(server.url, { width: 1280, height: 900 });
  ends.push(() => view.page.close());
  const show = (selector: string) => view.page.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView()`);
  await view.click("Fox");
  await view.click("Release");
  await view.click("Write the page");
  await view.until(
    "the pictures",
    "document.querySelectorAll('.shots img').length === 3 && !document.querySelector('[data-test=work]')",
    60,
  );
  await view.see("Say whether the words");
  await show("[data-test=game-page]");
  await view.picture("page-text");
  await show(".shots");
  await view.picture("page-pictures");

  await view.fill("[name=textByAi]", "yes");
  await view.fill("[name=page-target]", "me/fox");
  await view.click("Update the page…", "[data-test=game-page]");
  await view.until("the comparison", "document.querySelector('[data-test=compare]')", 60);
  expect(itch.seen.saves).toBe(0);
  const ticked = () =>
    view.page.evaluate<Record<string, boolean>>(
      "Object.fromEntries([...document.querySelectorAll('.changes > li')].map((one) => [one.querySelector('strong').innerText, one.querySelector('input').checked]))",
    );
  // What was written on itch.io is kept unless the user says otherwise.
  expect(await ticked()).toMatchObject({ "Short text": false, Description: true, "AI disclosure": true, Cover: true, Screenshots: true });
  await show("[data-test=compare]");
  await view.picture("page-compare");
  await view.click("Save to me/fox");
  await view.until("the result", "document.querySelector('[data-test=page-result]')", 60);
  await view.see("still not public");
  await show("[data-test=page-result]");
  await view.picture("page-result");
  expect(itch.game).toMatchObject({
    short: "Written on itch.io",
    title: "Fox",
    genre: "Puzzle",
    published: "draft",
    price: "$0.00",
    kinds: ["ai_text", "ai_code"],
  });
  expect(itch.game.screenshots).toHaveLength(2);

  // Neither the sign-in nor where it is kept reaches the agent.
  expect(agent.prompts.join()).not.toContain("itch-browser");
  expect(existsSync(home.itchBrowser)).toBe(true);
  await view.click("Sign out of itch.io");
  for (let i = 0; i < 50 && existsSync(home.itchBrowser); i++) await Bun.sleep(100);
  expect(existsSync(home.itchBrowser)).toBe(false);

  // A form the studio doesn't know leaves the text and pictures to use by hand.
  itch.habits.remove = "game[short_text]";
  const saves = itch.seen.saves;
  await view.click("Update the page…", "[data-test=game-page]");
  await view.see("edit form has changed", 60);
  await view.see("Fill it in by hand instead");
  await show("[data-test=page-problem]");
  await view.picture("page-problem");
  expect(itch.seen.saves).toBe(saves);

  await view.page.send("Emulation.setDeviceMetricsOverride", { width: 400, height: 850, deviceScaleFactor: 1, mobile: false });
  const wide =
    "[...document.querySelectorAll('.scroll *')].filter((one) => one.getBoundingClientRect().right > innerWidth + 1).map((one) => one.outerHTML.slice(0, 120))";
  expect(await view.page.evaluate<string[]>(wide)).toEqual([]);
  await show("[data-test=game-page]");
  await view.picture("page-narrow");
  await show(".shots");
  await view.picture("page-narrow-pictures");
  expect(view.errors).toEqual([]);
  expect(id).toBe("fox");
}, 240000);
