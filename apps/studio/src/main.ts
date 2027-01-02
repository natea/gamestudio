/** Runs the studio from its source. */
import { join } from "node:path";
import info from "../package.json";
import { start } from "./start.ts";
import { buildUi } from "./ui.ts";

const top = join(import.meta.dir, "../../..");
await start({ version: info.version ?? "source" }, [process.execPath, import.meta.path], async (home) => {
  const ui = join(home.folder, "ui");
  await buildUi(ui);
  return {
    templates: join(top, "templates"),
    skills: join(top, "vendor/gamedev-skills"),
    minecraftSkills: join(top, "vendor/minecraft-skills"),
    studioSkills: join(top, "skills"),
    ui,
  };
});
