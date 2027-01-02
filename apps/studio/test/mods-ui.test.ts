import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openStudio } from "./browser.ts";
import { modStudio, WISH } from "./mod-setup.ts";

const ends: (() => unknown)[] = [];
let made: Awaited<ReturnType<typeof modStudio>>;
beforeEach(async () => {
  made = await modStudio();
  ends.push(
    () => made.clean(),
    () => made.stop(),
  );
});
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});
const PHONE = { width: 390, height: 844 };
const open = async (size?: { width: number; height: number }) => {
  const user = await openStudio(made.server.url, size);
  ends.push(() => user.page.close());
  const has = (selector: string) => user.page.evaluate<boolean>(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
  const value = (selector: string) => user.page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)}).value`);
  const press = (selector: string) =>
    user.until(selector, `(() => { const one = document.querySelector(${JSON.stringify(selector)}); one?.click(); return one; })()`);
  /** Nothing may be wider than the screen. */
  const fits = async () =>
    expect(
      await user.page.evaluate<number>("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
    ).toBeLessThanOrEqual(0);
  return { ...user, has, value, press, fits };
};
const CHAT = 'textarea[aria-label="What to change"]';

test("the first mod asks before it downloads anything, then is made, tested and shown", async () => {
  made.workshop.ready = false;
  const user = await open();
  await user.fill("#description", WISH);
  // The studio works out from the words that this is a mod.
  await user.click("Make the game");
  await user.see("Set up the Minecraft tools");
  expect(await user.text()).toContain("GB to download");
  expect(await user.text()).toContain("doesn't accept it for you");
  expect(made.workshop.setups).toBe(0);
  await user.picture("mod-setup");

  await user.click("Download and set up");
  await user.see("This takes several minutes");
  const turns = "getComputedStyle(document.querySelector('[data-test=minecraft-stage] .spinner')).animationName";
  expect(await user.page.evaluate<string>(turns)).toBe("spin");
  await user.page.evaluate("document.querySelector('[data-test=minecraft-stage]').scrollIntoView({ block: 'end' })");
  await user.picture("mod-setup-busy");
  await user.see("The Minecraft tools are ready");
  await user.fill("[data-test=kind]", "minecraft");
  expect(await user.text()).not.toContain("Never sell it");
  await user.click("Make the mod");
  await user.until("the mod", "document.querySelector('[data-test=mod-needs]')");
  const text = await user.text();
  for (const words of ["26.4.1", "0.20.1 or newer", "0.170.1+26.4.1", "Passed its tests"]) expect(text).toContain(words);
  expect(await user.page.evaluate<string>("[...document.querySelectorAll('[role=tab]')].map((one) => one.innerText).join()")).toBe(
    "Play,Preview,Assets,History,Release",
  );
  const app = await user.page.evaluate<string>("document.querySelector('[data-test=curseforge-steps]').innerText");
  for (const words of ["26.4.1", "Fabric 0.20.1 or newer", "Fabric API 0.170.1+26.4.1", "mods folder"]) expect(app).toContain(words);
  await user.picture("mod-play");
  await user.page.evaluate("document.querySelector('[data-test=curseforge-steps]').scrollIntoView({ block: 'end' })");
  await user.picture("mod-play-steps");
  // The pictures from the test have a tab of their own.
  const pictures = "[...document.querySelectorAll('.game-shots img')].filter((one) => one.checkVisibility() && one.naturalWidth).length";
  expect(await user.page.evaluate<number>(pictures)).toBe(0);
  await user.click("Preview", "[role=tablist]");
  await user.until("the pictures", pictures);
  await user.see("Taken in the real game when version");
  await user.picture("mod-preview");
  expect(user.errors).toEqual([]);
}, 60000);

test("on an unsupported computer the choice explains itself, and games can still be made", async () => {
  made.workshop.supported = false;
  const user = await open();
  await user.fill("#description", "A fox in a forest");
  await user.fill("[data-test=kind]", "minecraft");
  await user.see("by a studio on Linux for now");
  expect(await user.page.evaluate<boolean>("document.querySelector('form.new button.main').disabled")).toBe(true);
  await user.fill("[data-test=kind]", "phaser");
  expect(await user.page.evaluate<boolean>("document.querySelector('form.new button.main').disabled")).toBe(false);
  expect(await user.has("[data-test=minecraft-unsupported]")).toBe(false);
}, 60000);

test("the guide fills the box on the home page and sends nothing", async () => {
  const user = await open(PHONE);
  await user.press("[data-test=open-guide]");
  await user.until("the guide", "document.querySelector('[data-test=guide]')");
  const text = await user.page.evaluate<string>("document.querySelector('dialog').textContent");
  for (const words of ["fox spawn egg", "can't sell a mod", "don't need a GitHub account", "last checked on 2027-01-01"])
    expect(text).toContain(words);
  expect(await user.page.evaluate<number>("document.querySelectorAll('[data-skill]').length")).toBe(13);
  // The pictures are part of the page, so the guide needs no internet.
  expect(
    await user.page.evaluate<boolean>(
      "[...document.querySelectorAll('dialog img')].every((one) => one.src.startsWith('data:') && one.naturalWidth > 400)",
    ),
  ).toBe(true);
  // Skills the studio can't use offer no button.
  expect(await user.has("[data-skill=minecraft-essentials-ops] button")).toBe(false);
  expect(await user.page.evaluate<string>("document.querySelector('[data-skill=minecraft-essentials-ops]').textContent")).toContain(
    "can't run or test servers",
  );
  await user.fits();
  await user.picture("guide-phone");
  await user.click("Start with this", "[data-test=guide]");
  expect(await user.value("#description")).toContain("fox whistle");
  expect(await user.value("[data-test=kind]")).toBe("minecraft");
  expect(await user.has("dialog")).toBe(false);
  expect(made.agent.prompts).toEqual([]);
  expect(user.errors).toEqual([]);
}, 60000);

test("in a mod the guide opens while work goes on, keeps what was written, and returns to the mod", async () => {
  const id = await made.mod();
  let finish = () => {};
  made.agent.next = () => new Promise<void>((done) => (finish = done));
  ends.push(() => finish());
  const user = await open();
  await user.click("Fox whistle");
  await user.see("Download the mod");
  await user.fill(CHAT, "Make it louder");
  await user.click("Send");
  await user.until("the work", "document.querySelector('[data-test=work]')");
  await user.fill(CHAT, "And then:");
  await user.press("[data-test=open-guide]");
  await user.until("the guide", "document.querySelector('[data-test=guide]')");
  await user.picture("guide");
  const before = made.agent.prompts.length;
  await user.press("[data-skill=minecraft-commands-scripting] summary");
  await user.click("Put this in the message box", "[data-skill=minecraft-commands-scripting]");
  expect(await user.value(CHAT)).toStartWith("And then:\nAdd a command /cobwebs");
  expect(made.agent.prompts).toHaveLength(before);
  expect(await user.has("[data-test=work]")).toBe(true);
  finish();
  await made.settled(id);
  expect(user.errors).toEqual([]);
}, 60000);

test("a release is made, tokens are saved, and each store is confirmed on its own", async () => {
  await made.mod();
  const user = await open();
  await user.click("Fox whistle");
  await user.click("Release");
  await user.fill("[data-test=license] input", "Sam");
  await user.click("Save the license");
  await user.see("License: All rights reserved");
  await user.click("Make the release");
  await user.until("the release", "document.querySelector('[data-test=released]')");
  expect(await user.text()).toContain("1.0.0+26.4.1");

  await user.click("Open Settings", "[data-test=store-curseforge]");
  await user.until("the Minecraft part", "document.querySelector('[data-test=section-minecraft]').getAttribute('aria-current')");
  for (const store of ["modrinth", "curseforge"]) {
    await user.fill(`[data-test=token-${store}] input`, made.stores.token);
    await user.click("Save", `[data-test=token-${store}]`);
    await user.until("the saved token", `document.querySelector('[data-test=token-${store}] button:nth-of-type(2)')`);
  }
  expect(await user.page.evaluate<string>("document.documentElement.outerHTML")).not.toContain(made.stores.token);
  await user.picture("mod-tokens");
  await user.click("← Back to the game");

  // A public project on Modrinth is refused, with the rule.
  made.stores.project.status = "approved";
  const modrinth = "[data-test=store-modrinth]";
  await user.fill(`${modrinth} form input`, "fox-whistle");
  await user.click("Upload…", modrinth);
  await user.until("the refusal", "document.querySelector('[data-test=store-refused]')");
  expect(await user.has(`${modrinth} [data-test=confirm-store]`)).toBe(false);
  made.stores.project.status = "unlisted";
  await user.fill(`${modrinth} form input`, "https://modrinth.com/mod/fox-whistle");
  await user.click("Upload…", modrinth);
  await user.until("the question", `document.querySelector('${modrinth} [data-test=confirm-store]')`);
  const asked = await user.page.evaluate<string>(`document.querySelector('${modrinth} [data-test=confirm-store]').innerText`);
  for (const words of ["Fox Whistle", "1.0.0+26.4.1", "Fabric API", "Search doesn't show it", "AI-generated code"])
    expect(asked).toContain(words);
  const button = `[...document.querySelectorAll('${modrinth} button')].find((one) => one.innerText.startsWith('Upload to'))`;
  expect(await user.page.evaluate<boolean>(`${button}.disabled`)).toBe(true);
  await user.picture("mod-release");
  await user.press(`${modrinth} [data-test=confirm-store] input`);
  await user.click("Upload to Modrinth", modrinth);
  await user.until("the result", "document.querySelector('[data-test=upload-modrinth].good')");

  const curseforge = "[data-test=store-curseforge]";
  made.stores.answer = "refuse";
  await user.fill(`${curseforge} form label:nth-of-type(1) input`, "123456");
  await user.fill(`${curseforge} form label:nth-of-type(2) input`, "Fox Whistle");
  await user.click("Upload…", curseforge);
  await user.until("the question", `document.querySelector('${curseforge} [data-test=confirm-store] input')?.checked`);
  await user.click("Upload to CurseForge", curseforge);
  await user.until("the refusal", "document.querySelector('[data-test=upload-curseforge].warn')");
  expect(await user.page.evaluate<string>("document.querySelector('[data-test=upload-curseforge]').innerText")).toContain("Invalid file");
  // Only the refused store can be tried again.
  expect(await user.has(`${curseforge} form`)).toBe(true);
  expect(await user.has(`${modrinth} form`)).toBe(false);
  expect(made.stores.uploads).toHaveLength(1);
  expect(user.errors).toEqual([]);

  const phone = await open(PHONE);
  await phone.click("Fox whistle");
  await phone.until("the mod", "document.querySelector('[data-test=mod-needs]')");
  await phone.fits();
  await phone.picture("mod-play-phone");
  await phone.click("Preview", "[role=tablist]");
  await phone.until("the pictures", "document.querySelector('.game-shots img')?.naturalWidth");
  await phone.fits();
  await phone.picture("mod-preview-phone");
  await phone.click("Release");
  await phone.until("the release", "document.querySelector('[data-test=released]')");
  await phone.fits();
  await phone.picture("mod-release-phone");
}, 90000);

test("a lost answer offers to look and to send again, and nothing by itself", async () => {
  const { id } = await made.released();
  await made.ask("minecraft/token", { store: "curseforge", token: made.stores.token });
  made.stores.answer = "lose";
  const user = await open();
  await user.click("Fox whistle");
  await user.click("Release");
  const curseforge = "[data-test=store-curseforge]";
  await user.fill(`${curseforge} form label:nth-of-type(1) input`, "123456");
  await user.fill(`${curseforge} form label:nth-of-type(2) input`, "Fox Whistle");
  await user.click("Upload…", curseforge);
  await user.click("Upload to CurseForge", curseforge);
  await user.see("did not say whether it got the file");
  expect(await user.has(`${curseforge} form`)).toBe(false);
  await user.picture("mod-upload-unknown");
  expect(made.stores.uploads).toHaveLength(1);
  made.stores.answer = "ok";
  await user.press(`${curseforge} .check input`);
  await user.click("Upload…", curseforge);
  await user.click("Upload to CurseForge", curseforge);
  await user.until("the result", "document.querySelector('[data-test=upload-curseforge].good')");
  expect(made.stores.uploads).toHaveLength(2);
  expect((await made.settled(id)).mod!.uploads).toHaveLength(1);
}, 60000);

test("the Assets tab of a mod shows each picture large and as the game draws it, with its state and warnings", async () => {
  await made.ask("limits", { repairs: 1, minutes: 5, askBeforeMaking: true });
  const scripted = made.agent.next;
  made.agent.next = async (run) => {
    mkdirSync(join(run.root, "assets"), { recursive: true });
    writeFileSync(
      join(run.root, "assets/plan.json"),
      JSON.stringify([
        { id: "fox-charm", use: { kind: "item", name: "fox_charm" }, purpose: "The charm in the hand", description: "A small orange fox" },
        { id: "long-bow", use: { kind: "item", name: "long_bow" }, purpose: "The bow", description: "A blue ice bow" },
        { id: "moss-tile", use: { kind: "block", name: "moss_tile" }, purpose: "All sides of the tile", description: "Pale moss" },
        { id: "ruby", use: { kind: "item", name: "ruby" }, purpose: "The ruby", description: "A chunky red gem" },
      ]),
    );
    await scripted(run);
  };
  const id = await made.mod();
  made.agent.next = scripted;
  const user = await open();
  await user.click("Fox whistle");
  await user.click("Assets");
  await user.see("0 of 4 are in the mod.");
  expect(await user.text()).toContain("4 still use a stand-in.");
  expect(await user.text()).toContain("Connect WanGP or Higgsfield");
  await user.fits();
  const drawn: Record<string, string> = { "fox-charm": "fox", "long-bow": "bow", "moss-tile": "bush" };
  await made.ask("host", { address: "http://127.0.0.1:7860", networkIsPrivate: true });
  made.provider.file = (request) =>
    readFileSync(
      join(
        import.meta.dir,
        "../../../packages/core/test/pictures",
        `${request.asset!.description.includes("bow") ? "bow" : drawn["fox-charm"]}.png`,
      ),
    );
  await user.until("the ruby's box", "document.querySelector('input[aria-label=\"Make ruby\"]')");
  for (const name of ["ruby", "moss-tile"]) await user.press(`input[aria-label="Make ${name}"]`);
  await user.click("Make 2 assets");
  const row = (name: string) => `[data-asset=${name}]`;
  await user.until("the charm", `document.querySelector('${row("fox-charm")} .current .pixels')`);
  await user.until("the choice", `document.querySelector('${row("long-bow")} [data-test=trial]')`);
  const own = await fetch(
    `http://127.0.0.1:${made.server.port}/api/projects/${id}/upload?${new URLSearchParams({ id: "moss-tile", name: "a.png", license: "CC0" })}`,
    {
      method: "POST",
      body: readFileSync(join(import.meta.dir, "../../../packages/core/test/pictures/bush.png")),
      headers: { "x-studio-token": made.server.token },
    },
  );
  expect(own.status).toBe(200);
  await user.until("the tile", `document.querySelector('${row("moss-tile")} .current .wall')`);
  const style = (selector: string, name: string) =>
    user.page.evaluate<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${name}`);
  expect(await style(`${row("fox-charm")} .pixels`, "imageRendering")).toBe("pixelated");
  expect(
    await user.page.evaluate<number[]>(`[...document.querySelectorAll('${row("fox-charm")} img')].map((one) => one.naturalWidth)`),
  ).toEqual([160, 16]);
  expect(await user.has(`${row("fox-charm")} .wall`)).toBe(false);
  const bow = await user.page.evaluate<string>(`document.querySelector('${row("long-bow")}').innerText`);
  for (const words of ["Needs your choice", "Too little of it is left", "Try 32×32", "Make a new picture", "Use it anyway"])
    expect(bow).toContain(words);
  expect(await user.page.evaluate<string>(`document.querySelector('${row("ruby")}').innerText`)).toContain("Stand-in");
  expect(await user.text()).not.toMatch(/in the game yet|placeholder|Make others match/);
  await user.picture("mod-assets");
  await user.page.evaluate(`document.querySelector('${row("fox-charm")}').scrollIntoView()`);
  await user.picture("mod-assets-below");
  await user.click("Use it anyway", row("long-bow"));
  await user.until("the bow", `document.querySelector('${row("long-bow")} .current .pixels')`);
  expect(user.errors).toEqual([]);

  const phone = await open(PHONE);
  await phone.click("Fox whistle");
  await phone.click("Assets");
  await phone.until("the tile", `document.querySelector('${row("moss-tile")} .wall')`);
  await phone.fits();
  await phone.page.evaluate(`document.querySelector('${row("moss-tile")}').scrollIntoView()`);
  await phone.picture("mod-assets-phone");
}, 90000);
