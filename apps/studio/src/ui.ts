import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

/** Bundles the studio's page into a folder. */
export async function buildUi(target: string) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const source = join(import.meta.dir, "ui");
  const built = await Bun.build({
    entrypoints: [join(source, "app.tsx")],
    target: "browser",
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!built.success) throw new Error(`The studio's page could not be built.\n${built.logs.join("\n")}`);
  await Bun.write(join(target, "app.js"), built.outputs[0]!);
  cpSync(join(source, "app.css"), join(target, "app.css"));
}
