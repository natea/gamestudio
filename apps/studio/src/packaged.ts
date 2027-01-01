/** Runs the studio from one executable, which carries its templates, guides and page. */
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import info from "../package.json";
import { packagedBuild } from "./build.ts";
import pack from "./pack.gen.bin" with { type: "file" };
import { start } from "./start.ts";

await start(packagedBuild(info.version, process.execPath), [process.execPath], async (home) => {
  const data = await Bun.file(pack).bytes();
  const folder = join(home.folder, "resources", Bun.hash(data).toString(36));
  if (!existsSync(folder)) {
    const files = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(data))) as Record<string, string>;
    const work = `${folder}.${process.pid}`;
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(work, name)), { recursive: true });
      writeFileSync(join(work, name), Buffer.from(text, "base64"));
    }
    // Older versions of these files are no longer needed.
    renameSync(work, folder);
    for (const old of new Bun.Glob("*").scanSync({ cwd: dirname(folder), onlyFiles: false }))
      if (join(dirname(folder), old) !== folder) rmSync(join(dirname(folder), old), { recursive: true, force: true });
  }
  return {
    templates: join(folder, "templates"),
    skills: join(folder, "skills"),
    minecraftSkills: join(folder, "minecraft-skills"),
    studioSkills: join(folder, "studio-skills"),
    ui: join(folder, "ui"),
  };
});
