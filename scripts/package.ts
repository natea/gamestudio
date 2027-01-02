/** Makes one program per platform: bun scripts/package.ts [target ...] */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import info from "../apps/studio/package.json";
import { buildFacts } from "../apps/studio/src/build.ts";
import { buildUi } from "../apps/studio/src/ui.ts";
import { SOURCES } from "./vendor-skills.ts";

const top = join(import.meta.dir, "..");
const all = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64", "windows-x64"];
const targets = process.argv.slice(2).length ? process.argv.slice(2) : all;
const out = join(top, "release");

// Written into the program, so a running studio can say exactly what it is.
const { commit, built } = buildFacts(top);
const facts = { GAMESTUDIO_COMMIT: commit, GAMESTUDIO_BUILT: built };

const ui = join(out, ".ui");
await buildUi(ui);
const files: Record<string, string> = {};
const packed = {
  templates: join(top, "templates"),
  skills: join(top, "vendor/gamedev-skills"),
  "minecraft-skills": join(top, "vendor/minecraft-skills"),
  "studio-skills": join(top, "skills"),
  ui,
};
for (const [name, folder] of Object.entries(packed))
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const inside = path.slice(folder.length).replaceAll("\\", "/");
    if (/\/(node_modules|dist)\//.test(inside)) continue;
    files[name + inside] = readFileSync(path).toString("base64");
  }
const pack = join(top, "apps/studio/src/pack.gen.bin");
writeFileSync(pack, Bun.gzipSync(JSON.stringify(files)));

const license = (name: string) => {
  const folder = join(top, "apps/studio/node_modules", name);
  const file = readdirSync(folder).find((one) => /^licen[cs]e/i.test(one));
  if (!file) throw new Error(`${name} has no license file.`);
  return `${name}\n\n${readFileSync(join(folder, file), "utf8").trim()}`;
};
const minecraft = SOURCES.find((source) => source.name === "minecraft-skills")!;
const notices = [
  "Game Studio includes the software below. Bun's own notices are at https://bun.com/docs/project/license.",
  ...["preact", "three"].map(license),
  `Game-building guides\n\n${readFileSync(join(top, "vendor/gamedev-skills/NOTICE"), "utf8").trim()}`,
  `Minecraft guides, from ${minecraft.repo} at ${minecraft.commit}\n\n${readFileSync(join(top, "vendor/minecraft-skills/LICENSE"), "utf8").trim()}`,
].join(`\n\n${"-".repeat(70)}\n\n`);

for (const target of targets) {
  if (!all.includes(target)) throw new Error(`Choose from ${all.join(", ")}.`);
  const name = `game-studio-${info.version}-${target}`;
  const folder = join(out, name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const program = join(folder, target.startsWith("windows") ? "game-studio.exe" : "game-studio");
  const run = Bun.spawnSync(
    [
      process.execPath,
      "build",
      "--compile",
      "--minify",
      `--target=bun-${target}`,
      ...Object.entries(facts).map(([name, value]) => `--define=process.env.${name}=${JSON.stringify(value)}`),
      join(top, "apps/studio/src/packaged.ts"),
      "--outfile",
      program,
    ],
    { cwd: top, stdout: "pipe", stderr: "pipe" },
  );
  if (run.exitCode) throw new Error(`${target}: ${run.stdout}${run.stderr}`);
  cpSync(join(top, "LICENSE"), join(folder, "LICENSE"));
  cpSync(join(top, "docs/install.md"), join(folder, "README.md"));
  writeFileSync(join(folder, "NOTICES.txt"), notices);
  cpSync(join(top, "plugins/studio_bridge"), join(folder, "studio_bridge"), {
    recursive: true,
    filter: (path) => !/__pycache__|[\\/]tests$/.test(path),
  });
  const archive = Bun.spawnSync(
    ["tar", ...(process.platform === "darwin" ? ["--no-xattrs", "--no-mac-metadata"] : []), "-czf", `${name}.tar.gz`, name],
    { cwd: out, env: { ...process.env, COPYFILE_DISABLE: "1" } },
  );
  if (archive.exitCode) throw new Error(`${target}: ${archive.stderr}`);
  console.log(`${name}.tar.gz  ${(Bun.file(join(out, `${name}.tar.gz`)).size / 1048576).toFixed(0)} MB`);
}
rmSync(ui, { recursive: true, force: true });
