import { afterAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildGame } from "@studio/agent-runner";
import * as core from "@studio/core";
import { findChrome, Page, playtest, serveGame } from "@studio/playtest";
import { png, wav } from "../../../packages/core/test/samples.ts";

const base = mkdtempSync(join(tmpdir(), "studio-release-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");
let root = "";
let target = "";
beforeEach(async () => {
  root = (
    await core.createProject(
      join(base, crypto.randomUUID()),
      { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") },
      { description: "a fox in a forest", name: "Fox & <Friends>" },
    )
  ).root;
  target = join(root, "release");
});
const made = (...models: string[]): core.Provenance => ({
  source: "generated",
  date: "2026-01-01",
  prompt: "p",
  models: models.map((model) => ({ role: "generation", model })),
  steps: [],
});
const checks: core.ReleaseChecks = { build: buildGame, playtest: (folder) => playtest(folder) };

test("a blocked asset stops the export and names the asset, the model and the term", async () => {
  core.planAssets(root, [{ id: "crate", type: "sprite", purpose: "x", description: "a crate" }]);
  core.addVersion(root, "crate", png(), made("qwen_image_21"));
  const never = { build: () => Promise.reject(new Error("built")), playtest: () => Promise.reject(new Error("played")) };
  const problem = await core.exportRelease(root, target, never).catch((error: Error) => error.message);
  expect(problem).toContain("crate");
  expect(problem).toContain("Qwen Image 2.1");
  expect(problem).toContain("Non-commercial");
  expect(existsSync(target)).toBe(false);
});

test("a clean build plays from a plain web server, with credits inside and notices in them", async () => {
  core.planAssets(root, [
    { id: "player", type: "sprite", purpose: "x", description: "a fox" },
    { id: "hop", type: "sfx", purpose: "x", description: "a hop" },
    { id: "mine", type: "sprite", purpose: "x", description: "my own" },
  ]);
  core.addVersion(root, "player", png(), made("z_image", "birefnet-general"));
  core.addVersion(root, "hop", wav(1), made("stable_audio3_small_sfx"));
  core.addVersion(root, "mine", png(), {
    source: "user",
    date: "2026-01-01",
    models: [],
    steps: [],
    license: "CC0",
    originalName: "rock.png",
  });
  const info = core.openProject(root);
  for (const condition of ["revenue", "registered"]) core.confirmCondition(info, "stable-audio-3", condition, "2026-01-01");
  core.saveProject(root, info);

  const { disclosure } = await core.exportRelease(root, target, checks);
  const credits = readFileSync(join(target, "credits.html"), "utf8");
  expect(credits).toContain("Powered by Stability AI");
  expect(credits).toContain("wangp.ai");
  expect(credits).toContain("Phaser");
  expect(credits).toContain("rock.png: CC0");
  expect(credits).not.toContain("<Friends>");
  expect(disclosure).toContain("1 sprite (Z-Image Turbo, BiRefNet)");
  expect(disclosure).toContain("1 sound effect (Stable Audio 3)");
  expect(disclosure).toContain("AI disclosure section");

  // The project is gone: only the release folder is served, and the rules forbid any other address.
  const alone = join(base, "alone");
  await Bun.$`cp -R ${target} ${alone}`.quiet();
  rmSync(root, { recursive: true, force: true });
  expect((await playtest(alone)).problems).toEqual([]);
  const server = serveGame(() => alone);
  const page = await Page.open(findChrome()!);
  try {
    await page.send("Page.navigate", { url: server.url });
    await Bun.sleep(1000);
    expect(await page.evaluate<string>("document.querySelector('a[href=\"./credits.html\"]').innerText")).toBe("Credits");
  } finally {
    await page.close();
    server.stop();
  }
}, 120000);

test("a failed playtest keeps the previous release", async () => {
  mkdirSync(target);
  writeFileSync(join(target, "old"), "");
  const bad = { build: buildGame, playtest: async () => ({ ok: false, problems: ["It crashed."] }) };
  expect(core.exportRelease(root, target, bad)).rejects.toThrow("It crashed.");
  await Bun.sleep(0);
  expect(existsSync(join(target, "old"))).toBe(true);
}, 60000);

test("itch.io gets the build only as named, and a refusal is never called published", async () => {
  mkdirSync(target);
  writeFileSync(join(target, "credits.html"), "");
  const butler = join(base, "butler");
  const script = (body: string) => {
    writeFileSync(butler, `#!/bin/sh\n${body}\n`);
    chmodSync(butler, 0o755);
  };
  script(`echo "$@" > ${join(base, "args")}`);
  expect(await core.publishToItch(target, "me/fox", "1.0.0", butler)).toEqual({
    channel: "html5",
    version: "1.0.0",
    link: "https://me.itch.io/fox",
  });
  expect(readFileSync(join(base, "args"), "utf8").trim()).toBe(`push ${target} me/fox:html5 --userversion 1.0.0`);
  script('echo "itch.io API error: invalid game" >&2; exit 1');
  expect(core.publishToItch(target, "me/fox", "1.0.1", butler)).rejects.toThrow("itch.io/game/new");
  await Bun.sleep(50);
  // butler's own words when nobody has signed in, from butler 15.
  script(
    'echo "Please set BUTLER_API_KEY to your API key." >&2; echo "No credentials and stdin is not a terminal - terminating." >&2; exit 1',
  );
  expect(core.publishToItch(target, "me/fox", "1.0.1", butler)).rejects.toThrow("Run butler login in a terminal");
  expect(core.publishToItch(target, "--help", "1.0.1", butler)).rejects.toThrow("username/game");
  expect(core.publishToItch(target, "me/fox", "--x y", butler)).rejects.toThrow("version");
  expect(core.publishToItch(target, "me/fox", "1.0.1", join(base, "nothing"))).rejects.toThrow("butler");
});
