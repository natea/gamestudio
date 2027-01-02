import { afterEach, expect, test } from "bun:test";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadManifest } from "@studio/core";
import { fakeElevenLabs, KEY } from "../../../packages/render-elevenlabs/test/fake-api.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const asset = (root: string, id: string) => loadManifest(root).assets.find((one) => one.id === id)!;
const until = async (what: string, done: () => unknown) => {
  for (let tries = 0; tries < 600; tries++) {
    if (await done()) return;
    await Bun.sleep(100);
  }
  throw new Error(`Waited for ${what}.`);
};

test("music goes to ElevenLabs only when the user chooses it on a paid plan, and a game that is sold confirms the limits first", async () => {
  const api = fakeElevenLabs();
  const made = await studioFixture({ elevenlabsApi: api.url });
  ends.push(api.stop, made.clean, made.stop);
  const { studio, agent, provider, call } = made;
  await studio.setHost({ address: "http://127.0.0.1:7860" });

  // Connecting the key moves sound effects, not music: music costs far more, so it is the user's own choice.
  expect(() => studio.setMusic("elevenlabs")).toThrow("Connect ElevenLabs first");
  await studio.setElevenLabs(KEY);
  expect(studio.state()).toMatchObject({ sounds: "elevenlabs", music: "wangp", paid: ["sfx"] });
  studio.setMusic("elevenlabs");
  expect(studio.state()).toMatchObject({ music: "elevenlabs", paid: ["music", "sfx"] });
  // Voices and 3D models stay with WanGP.
  expect(studio.state().makes).toEqual(expect.arrayContaining(["voice", "model"]));

  // The free plan can't be chosen for music, and a plan that stops being paid sends music back to WanGP.
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  await studio.setElevenLabs("");
  expect(studio.state()).toMatchObject({ music: "wangp", sounds: "elevenlabs", paid: ["sfx"] });
  studio.setMusic("wangp");
  expect(() => studio.setMusic("elevenlabs")).toThrow("needs a paid plan");
  api.subscription = { ...api.subscription, tier: "creator", status: "active" };
  await studio.setElevenLabs("");
  studio.setMusic("elevenlabs");

  // A game that is sold: the track is held until both limits are confirmed, and nothing is sent.
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  await until("the picture", () => existsSync(join(project.root, "assets")) && asset(project.root, "hero")?.current);
  await until("the game", async () => !(await project.state()).work);
  const theme = async () => (await project.state()).assets.find((one) => one.id === "theme")!;
  expect((await theme()).needs[0]!.conditions!.map((one) => one.id)).toEqual(["game-revenue", "developer-revenue"]);
  expect(() => project.generate(["theme"])).toThrow("once you confirm its conditions");
  expect(api.sounds).toBe(0);
  for (const condition of ["game-revenue", "developer-revenue"])
    expect((await call(`/api/projects/${id}/confirm`, { model: "elevenlabs-music", condition })).status).toBe(200);
  expect((await theme()).needs).toEqual([]);

  project.generate(["theme"]);
  await until("the track", () => asset(project.root, "theme").current);
  expect(asset(project.root, "theme").versions[0]).toMatchObject({
    facts: { format: "mp3" },
    provenance: { models: [{ role: "generation", model: "music_v2" }] },
  });
  expect(asset(project.root, "theme").versions[0]!.facts.seconds).toBeCloseTo(30, 0);
  expect(api.tracks).toMatchObject([{ music_length_ms: 30000, model_id: "music_v2", force_instrumental: true }]);
  expect(api.sounds).toBe(1);
  expect((await project.state()).problems).toEqual([]);
  // WanGP made the picture and no music.
  expect([...provider.jobs.values()].map((job) => job.request.asset?.type)).toEqual(["sprite"]);

  // Removing the key sends music back to WanGP.
  await until("the game", async () => !(await project.state()).work);
  await studio.removeElevenLabs();
  expect(studio.state()).toMatchObject({ music: "wangp", sounds: "wangp", paid: [] });
}, 180000);

test("the user chooses ElevenLabs for music in Settings, confirms the limits on the Assets tab, approves a track and hears it", async () => {
  const api = fakeElevenLabs();
  const made = await studioFixture({ elevenlabsApi: api.url });
  ends.push(api.stop, made.clean, made.stop);
  const { studio, agent, call } = made;
  await studio.removeHost();

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("No WanGP");
  await user.click("ElevenLabs");
  for (const said of [
    "Music needs a paid ElevenLabs plan.",
    "not shared as standalone tracks or as a music library",
    "under US$500,000 and all your games together under US$1,000,000 a year",
    "Enterprise Music plan",
  ])
    await user.see(said);

  // On the free plan the choice is not there, and the reason is.
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  await user.fill("[data-test=elevenlabs-key]", KEY);
  await user.click("Connect", "[data-test=elevenlabs]");
  await user.see("Music can't be made at ElevenLabs with this key: it needs a paid plan.");
  expect(await user.page.evaluate("document.querySelector('[data-test=music]')")).toBeNull();

  api.subscription = { ...api.subscription, tier: "creator", status: "active" };
  await user.click("Save and check", "[data-test=elevenlabs]");
  await user.until("the music choice", "document.querySelector('[data-test=music]')?.value === 'wangp'");
  await user.fill("[data-test=music]", "elevenlabs");
  await until("the choice", () => studio.state().music === "elevenlabs");
  await user.click("← Back to your games");

  agent.next = ({ root }) =>
    writeFileSync(
      join(root, "assets/plan.json"),
      JSON.stringify([
        { id: "theme", type: "music", purpose: "Plays all the time", description: "Calm forest music" },
        { id: "jump", type: "sfx", purpose: "When the player jumps", description: "A short soft hop" },
      ]),
    );
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  await until("the game", async () => !(await project.state()).work);

  await user.page.evaluate("location.reload()");
  await user.click("A fox in a forest");
  await user.click("Assets");
  // The game is sold, so the track waits for the two limits, each with a button.
  await user.see("To sell a game with this, confirm that each of these is true:");
  await user.see("This game has earned less than US$500,000 since its first commercial release.");
  await user.see("ElevenLabs makes 1 sound effect, which costs credits from your ElevenLabs plan.");
  const waiting = "document.querySelectorAll('[data-asset=theme] [data-test=conditions] button').length";
  await user.click("This is true", "[data-asset=theme]");
  await user.until("one condition left", `${waiting} === 1`);
  await user.click("This is true", "[data-asset=theme]");
  await user.until("no condition left", `${waiting} === 0`);
  await user.see(
    "ElevenLabs makes 1 sound effect and 1 music track of about 30 seconds, which cost credits from your ElevenLabs plan. Music costs far more credits than a sound effect.",
  );
  expect(api.sounds).toBe(0);
  await user.click("Make 2 assets");
  await user.until("the track", `document.querySelector('[data-asset=theme] figure audio')`, 90);
  expect(asset(project.root, "theme")).toMatchObject({ current: 1, versions: [{ provenance: { models: [{ model: "music_v2" }] } }] });
  expect(api.tracks).toHaveLength(1);
  expect(api.sounds).toBe(2);
  expect(user.errors).toEqual([]);
}, 240000);
