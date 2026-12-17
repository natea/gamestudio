import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "@studio/core";
import { playtest } from "@studio/playtest";

const base = mkdtempSync(join(tmpdir(), "studio-templates-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const repo = join(import.meta.dir, "..", "..", "..");

// Only the steps of the project's own README: no studio code touches the copy.
async function followReadme(root: string) {
  for (const step of [["install"], ["run", "build"]]) {
    const run = Bun.spawnSync([process.execPath, ...step], { cwd: root, stderr: "pipe", stdout: "pipe" });
    if (run.exitCode) throw new Error(`${run.stdout}${run.stderr}`);
  }
}

// Files a render host really made, so a game that only works with placeholders fails here.
const REAL = {
  phaser: [
    ["player", "sprite", "images/sprite-fox.png"],
    ["sky", "image", "images/texture-moss.jpg"],
    ["theme", "music", "audio/music-loop.ogg"],
    ["swing", "sfx", "audio/sfx-sword.ogg"],
  ],
  three: [
    ["player", "model", "models/lantern-trellis2.glb"],
    ["ground", "texture", "images/texture-moss.jpg"],
    ["theme", "music", "audio/music-loop.ogg"],
    ["line", "voice", "audio/voice-storyteller.ogg"],
  ],
} as const;

for (const engine of ["phaser", "three"] as const)
  test(`the ${engine} template builds and plays from a copy, with placeholders and with real files`, async () => {
    const { root } = await core.createProject(
      join(base, engine),
      { templates: join(repo, "templates"), skills: join(repo, "vendor", "gamedev-skills") },
      { description: "a small test", engine },
    );
    const copy = join(base, `${engine}-elsewhere`);
    cpSync(root, copy, { recursive: true });
    rmSync(root, { recursive: true });
    // Use every kind of asset the engine can load.
    const used = join(copy, "src/used-assets.ts");
    const extra = REAL[engine]
      .filter(([id]) => id !== "player" && id !== "ground")
      .map(([id, type]) => `  ${id}: { type: "${type}"${type === "image" ? ", width: 640, height: 360" : ""} },\n`);
    writeFileSync(used, readFileSync(used, "utf8").replace("} satisfies", `${extra.join("")}} satisfies`));
    await followReadme(copy);
    const empty = await playtest(join(copy, "dist"));
    expect(empty.problems).toEqual([]);
    expect(empty.responded.length).toBeGreaterThan(0);

    for (const [id, type, file] of REAL[engine]) {
      core.planAssets(copy, [{ id, type, purpose: "test", description: "test", limits: { maxWidth: 2048, maxHeight: 2048 } }]);
      const data = readFileSync(join(repo, "docs/spikes", file));
      core.addVersion(copy, id, data, { source: "user", date: "2026-01-01", models: [], steps: [], license: "mine" });
    }
    await followReadme(copy);
    const out = process.env.STUDIO_PICTURES && join(process.env.STUDIO_PICTURES, engine);
    expect((await playtest(join(copy, "dist"), out ? { out } : {})).problems).toEqual([]);
  }, 180000);
