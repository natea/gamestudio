import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pageHtml } from "@studio/core";
import { png } from "../../core/test/samples.ts";
import { compare, type Field, ItchPage, type Wanted } from "../src/index.ts";
import { type FakeGame, fakeItch } from "./fake-itch.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

function fixture(changes: Partial<FakeGame> = {}) {
  const site = fakeItch(changes);
  const folder = mkdtempSync(join(tmpdir(), "itch-test-"));
  ends.push(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }), site.stop);
  const picture = (name: string) => {
    writeFileSync(join(folder, name), png());
    return { path: join(folder, name), hash: name };
  };
  const wanted: Wanted = {
    title: "Fox & Owl",
    short: "Sneak past the owl",
    description: pageHtml("A fox & an **owl**.\n\n## How to play\n\n- Move: arrows\n- Dash: Space"),
    genre: "Puzzle",
    tags: ["fox", "cute"],
    size: { width: 960, height: 540 },
    ai: { graphics: true, sound: false, text: true, code: true, note: "Graphics: 2 sprites." },
    cover: picture("cover.png"),
    screenshots: [picture("one.png"), picture("two.png")],
  };
  const stop = new AbortController();
  const stages: string[] = [];
  const on = { stage: (text: string) => void stages.push(text), signal: stop.signal };
  const profile = join(folder, "browser");
  const itch = new ItchPage({ profile, origin: site.origin, headless: true, signInMinutes: 0.5 });
  return { site, wanted, itch, on, stages, stop, profile };
}
const fields = (changes: { field: Field }[]) => changes.map((change) => change.field);

test("signs in once, fills in every field, and leaves the price and the draft alone", async () => {
  const { site, wanted, itch, on, stages, profile } = fixture();
  site.habits.signedIn = true;
  const compared = await itch.compare("me/fox", wanted, undefined, undefined, on);
  expect(stages).toContain("Waiting for you to sign in, in the itch.io window");
  expect(compared.id).toBe("7");
  expect(compared.visibility).toBe("draft");
  expect(fields(compared.changes)).toEqual(["title", "short", "description", "genre", "tags", "size", "ai", "cover", "screenshots"]);
  expect(compared.changes.some((change) => change.edited)).toBe(false);
  expect(site.seen.saves).toBe(0);
  if (process.platform !== "win32") expect(statSync(profile).mode & 0o777).toBe(0o700);

  const result = await itch.save(compared, fields(compared.changes), wanted, undefined, on);
  expect(result.missed).toEqual([]);
  expect(result.saved).toEqual(fields(compared.changes));
  expect(site.seen).toEqual({ saves: 1, uploads: ["cover.png", "one.png", "two.png"], passwords: 1 });
  expect(site.game).toMatchObject({
    title: "Fox & Owl",
    genre: "Puzzle",
    tags: ["cute", "fox"],
    width: "960",
    height: "540",
    ai: "yes",
    kinds: ["ai_graphics", "ai_text", "ai_code"],
    note: "Graphics: 2 sprites.",
    price: "$0.00",
    published: "draft",
  });
  expect(site.game.description).toContain("<strong>owl</strong>");
  expect(site.game.screenshots).toHaveLength(2);

  // Nothing is left to change, and an edit made on itch.io is pointed out.
  expect((await itch.compare("me/fox", wanted, result.record, "7", on)).changes).toEqual([]);
  site.game.short = "My own words";
  const [own, ...others] = (await itch.compare("me/fox", wanted, result.record, "7", on)).changes;
  expect(others).toEqual([]);
  expect(own).toEqual({ field: "short", label: "Short text", now: "My own words", next: "Sneak past the owl", edited: true });

  itch.signOut();
  expect(existsSync(profile)).toBe(false);
}, 90000);

test("saves only the chosen fields, and names a tag itch.io drops", async () => {
  const { site, wanted, itch, on } = fixture({ short: "Written on itch.io" });
  site.habits.signedIn = true;
  site.habits.drops = ["fox"];
  const compared = await itch.compare("me/fox", wanted, undefined, undefined, on);
  expect(compared.changes.find((change) => change.field === "short")?.edited).toBe(true);
  const result = await itch.save(compared, ["tags"], wanted, undefined, on);
  expect(result.missed).toEqual(["itch.io dropped the tag fox."]);
  expect(result.saved).toEqual([]);
  expect(site.game).toMatchObject({ short: "Written on itch.io", title: "My first title", tags: ["cute"], ai: "" });
  expect(site.seen.uploads).toEqual([]);
}, 60000);

test("saves nothing when the form has changed, the page moved on, or it is another game", async () => {
  const { site, wanted, itch, on } = fixture();
  site.habits.signedIn = true;
  const compared = await itch.compare("me/fox", wanted, undefined, undefined, on);
  site.game.short = "Changed meanwhile";
  expect(await itch.save(compared, ["short"], wanted, undefined, on).catch((error: Error) => error.message)).toContain("Compare again");
  site.game.short = "";
  const failed = (work: Promise<unknown>) =>
    work.then(
      () => "",
      (error: Error) => error.message,
    );
  site.habits.remove = "ai_graphics";
  expect(await failed(itch.save(compared, ["short", "ai"], wanted, undefined, on))).toContain("AI disclosure (graphics)");
  site.habits.remove = "game_genre_input";
  expect(await failed(itch.compare("me/fox", wanted, undefined, undefined, on))).toContain("genre could not be filled in");
  site.habits.remove = "";
  expect(await failed(itch.compare("me/cat", wanted, undefined, undefined, on))).toContain("no game at me/cat");
  expect(await failed(itch.compare("you/fox", wanted, undefined, undefined, on))).toContain("doesn't seem to be you");
  expect(await failed(itch.compare("me/cat", wanted, undefined, "7", on))).toContain("is for fox, not cat");
  expect(
    await failed(
      itch
        .compare("me/fox", { ...wanted, genre: "Rhythm" }, undefined, "7", on)
        .then((one) => itch.save(one, ["genre"], { ...wanted, genre: "Rhythm" }, undefined, on)),
    ),
  ).toContain('no "Rhythm"');
  expect(site.seen.saves).toBe(0);
}, 120000);

test("a page that changes its visibility by itself is reported", async () => {
  const { site, wanted, itch, on } = fixture();
  site.habits.signedIn = true;
  site.habits.onSave = (game) => {
    game.published = "published";
  };
  const compared = await itch.compare("me/fox", wanted, undefined, undefined, on);
  expect((await itch.save(compared, ["short"], wanted, undefined, on)).missed[0]).toContain("visibility changed from draft to published");
}, 60000);

test("waiting for a sign-in can be stopped", async () => {
  const { wanted, itch, on, stop, stages } = fixture();
  const work = itch.compare("me/fox", wanted, undefined, undefined, on).catch((error: Error) => error.message);
  for (let i = 0; i < 200 && !stages.some((stage) => stage.startsWith("Waiting")); i++) await Bun.sleep(50);
  expect(() => itch.signOut()).toThrow("window is open");
  stop.abort();
  expect(await work).toContain("Stopped");
}, 60000);

test("the same words in other markup are no change, and other markup on the same words is", () => {
  const live = {
    title: "T",
    slug: "t",
    short: "s",
    description: "<p>A <b>fox</b>&nbsp;&amp; an owl</p>\n<ul><li>one</li></ul>",
    genre: "Puzzle",
    tags: ["b", "a"],
    size: null,
    ai: { generated: true, graphics: false, sound: false, text: false, code: true, note: "" },
    cover: "",
    screenshots: [],
    price: "",
    visibility: "draft",
  };
  const same: Wanted = {
    title: "T",
    short: "s",
    description: pageHtml("A **fox** & an owl\n\n- one"),
    genre: "puzzle",
    tags: ["a", "b"],
    ai: { graphics: false, sound: false, text: false, code: true, note: "" },
    cover: null,
    screenshots: [],
  };
  expect(compare(live, same)).toEqual([]);
  expect(fields(compare(live, { ...same, description: pageHtml("A fox & an owl\n\n- one") }))).toEqual(["description"]);
});
