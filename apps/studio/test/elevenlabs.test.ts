import { afterEach, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadManifest } from "@studio/core";
import { fakeElevenLabs, KEY } from "../../../packages/render-elevenlabs/test/fake-api.ts";
import { openStudio } from "./browser.ts";
import { studioFixture, writePlan } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

const search = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.includes("node_modules"))
    .filter((entry) => readFileSync(join(entry.parentPath, entry.name)).includes(KEY));
const asset = (root: string, id: string) => loadManifest(root).assets.find((one) => one.id === id)!;
const until = async (what: string, done: () => unknown) => {
  for (let tries = 0; tries < 600; tries++) {
    if (await done()) return;
    await Bun.sleep(100);
  }
  throw new Error(`Waited for ${what}.`);
};

test("sound effects go to ElevenLabs once the user approves, music stays with WanGP, and the key stays in the keychain", async () => {
  const api = fakeElevenLabs();
  const made = await studioFixture({ elevenlabsApi: api.url });
  ends.push(api.stop, made.clean, made.stop);
  const { studio, agent, provider, call, secrets, folder } = made;
  await studio.setHost({ address: "http://127.0.0.1:7860" });

  // A key ElevenLabs refuses, and one it can't be asked about, are not kept.
  expect(studio.setElevenLabs("wrong")).rejects.toThrow("Invalid API key");
  expect(studio.setElevenLabs("two words")).rejects.toThrow("without spaces");
  await Bun.sleep(200);
  expect(studio.state()).toMatchObject({ elevenlabs: null, sounds: "wangp" });
  expect(secrets.values.size).toBe(0);
  expect(() => studio.setSounds("elevenlabs")).toThrow("Connect ElevenLabs first");

  await studio.setElevenLabs(KEY);
  expect(studio.state()).toMatchObject({
    sounds: "elevenlabs",
    paid: ["sfx"],
    elevenlabs: { health: { ready: true, plan: "creator", balance: { credits: 99000 } } },
  });
  expect([...secrets.values.values()]).toEqual([KEY]);

  // Nothing asks first by default: WanGP makes the picture and the music, and the sound that costs credits waits.
  agent.next = ({ root }) => writePlan(root);
  const { id } = (await (await call("/api/projects", { description: "A fox in a forest" })).json()) as { id: string };
  const project = await studio.project(id);
  await until("the picture and the music", () => existsSync(join(project.root, "assets")) && asset(project.root, "theme")?.current);
  await until("the game", async () => !(await project.state()).work);
  expect(api.sounds).toBe(0);
  expect((await project.state()).assets.find((one) => one.id === "jump")).toMatchObject({ needs: [], job: null });

  // A sound keeps its maker when the choice changes while it is being made.
  const gate = Promise.withResolvers<void>();
  api.gate = gate.promise;
  project.generate(["jump"]);
  await until("the request", () => api.sounds === 1);
  studio.setSounds("wangp");
  gate.resolve();
  await until("the sound", () => asset(project.root, "jump").current);
  expect(asset(project.root, "jump").versions[0]).toMatchObject({
    facts: { format: "wav" },
    provenance: {
      models: [{ role: "generation", model: "eleven_text_to_sound_v3" }],
      steps: expect.arrayContaining(["peak set to -3 dB"]),
    },
  });
  expect((await project.state()).problems).toEqual([]);
  expect(api.bodies[0]).toMatchObject({ text: expect.stringContaining("A short soft hop."), loop: false, duration_seconds: 2 });
  expect([...provider.jobs.values()].map((job) => job.request.asset?.type).sort()).toEqual(["music", "sprite"]);
  expect(api.sounds).toBe(1);
  await until("the credits left", () => studio.state().elevenlabs?.health?.balance?.credits === 98900);

  // The key is not on disk, in an answer, in what the agent was told, or in the environment programs are started with.
  await until("the game", async () => !(await project.state()).work);
  expect(search(folder)).toEqual([]);
  expect([await (await call("/api/state")).text(), ...agent.prompts, JSON.stringify(process.env)].join("\n")).not.toContain(KEY);

  // The free plan makes sounds for games that are never sold, and for no others.
  await studio.removeElevenLabs();
  expect(secrets.values.size).toBe(0);
  api.subscription = { ...api.subscription, tier: "free", status: "free" };
  await studio.setElevenLabs(KEY);
  expect(studio.state()).toMatchObject({
    sounds: "elevenlabs",
    paid: ["sfx"],
    elevenlabs: { health: { ready: true, plan: "free", nonCommercial: true } },
  });
  const land = async () => (await project.state()).assets.find((one) => one.id === "land")!;
  // This game is sold, so a new sound is held, and nothing is sent even when it is asked for.
  await call(`/api/projects/${id}/plan`, { id: "land", type: "sfx", purpose: "When the fox lands", description: "A soft thud on moss" });
  expect((await land()).needs).toMatchObject([{ modelId: "elevenlabs-sound-effects-v3-free" }]);
  expect(() => project.generate(["land"])).toThrow("free plan allows non-commercial use only");
  expect((await land()).job).toBeNull();
  expect(api.sounds).toBe(1);
  // Never sold: the same sound is made, and its record says which plan made it.
  expect((await call(`/api/projects/${id}/intent`, { intent: "non-commercial" })).status).toBe(200);
  expect((await land()).needs).toEqual([]);
  project.generate(["land"]);
  await until("the free plan's sound", () => asset(project.root, "land").current);
  expect(asset(project.root, "land").versions.at(-1)!.provenance).toMatchObject({ models: [{ model: "eleven_text_to_sound_v3:free" }] });
  expect(api.sounds).toBe(2);
  expect((await project.state()).problems).toEqual([]);
  // Sold after all: the free plan's sound must be made again, and the paid plan's may stay.
  await until("the game", async () => !(await project.state()).work);
  expect((await call(`/api/projects/${id}/intent`, { intent: "commercial" })).status).toBe(200);
  expect((await project.state()).problems).toMatchObject([{ asset: "land", findings: [{ modelId: "elevenlabs-sound-effects-v3-free" }] }]);
}, 180000);

test("the user connects ElevenLabs in Settings, approves a sound next to music that still needs WanGP, and hears it", async () => {
  const api = fakeElevenLabs();
  const made = await studioFixture({ elevenlabsApi: api.url });
  ends.push(api.stop, made.clean, made.stop);
  const { studio, agent, call, secrets } = made;
  await studio.removeHost();

  const user = await openStudio(made.server.url);
  ends.push(() => user.page.close());
  await user.click("No WanGP");
  await user.click("ElevenLabs");
  for (const said of [
    "The descriptions of your sounds and music are sent to ElevenLabs.",
    "Each sound or track costs credits from your own ElevenLabs plan",
    "may be used only inside a game, not shared as standalone files or as a sound library",
  ])
    await user.see(said);
  await user.fill("[data-test=elevenlabs-key]", "wrong");
  await user.click("Connect", "[data-test=elevenlabs]");
  await user.see("ElevenLabs refused this key (401): Invalid API key");
  expect(secrets.values.size).toBe(0);
  await user.fill("[data-test=elevenlabs-key]", KEY);
  await user.click("Connect", "[data-test=elevenlabs]");
  await user.see("ElevenLabs accepts your key. Plan: creator. 99,000 credits left.");
  expect([...secrets.values.values()]).toEqual([KEY]);
  expect(await user.page.evaluate("document.querySelector('[data-test=sounds]').value")).toBe("elevenlabs");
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
  await Bun.sleep(2500);
  expect(api.sounds).toBe(0);

  await user.page.evaluate("location.reload()");
  await user.click("A fox in a forest");
  await user.click("Assets");
  await user.see(
    "Nothing is made until you approve it. Connect WanGP to make the other 1 (music). ElevenLabs makes 1 sound effect, which costs credits from your ElevenLabs plan.",
  );
  await user.click("Make 1 asset");
  await user.until("the sound", `document.querySelector('[data-asset=jump] figure audio')`, 60);
  expect(asset(project.root, "jump")).toMatchObject({
    current: 1,
    versions: [{ provenance: { models: [{ model: "eleven_text_to_sound_v3" }] } }],
  });
  expect(api.sounds).toBe(1);
  expect(asset(project.root, "theme").current).toBe(0);

  // Settings shows what is left, and removing the key sends sound effects back to WanGP.
  await until("the game", async () => !(await project.state()).work);
  await user.click("No WanGP");
  await user.click("ElevenLabs");
  await user.see("Plan: creator. 98,900 credits left.");
  await user.click("Disconnect", "[data-test=elevenlabs]");
  await user.click("Yes, disconnect", "[data-test=elevenlabs]");
  await user.until("the key gone", "!document.querySelector('[data-test=elevenlabs-status]')");
  expect(secrets.values.size).toBe(0);
  expect(studio.state()).toMatchObject({ sounds: "wangp", elevenlabs: null, makes: [] });
  expect(user.errors).toEqual([]);
}, 180000);
