import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { BunPlugin } from "bun";

/** The guide's pictures become part of the page, so it works without the internet and without more files to serve. */
const pictures: BunPlugin = {
  name: "pictures",
  setup(build) {
    build.onLoad({ filter: /\.jpg$/ }, async ({ path }) => ({
      loader: "js",
      contents: `export default "data:image/jpeg;base64,${Buffer.from(await Bun.file(path).bytes()).toString("base64")}"`,
    }));
  },
};

/** Bundles the studio's page into a folder. */
export async function buildUi(target: string) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  const source = join(import.meta.dir, "ui");
  const built = await Bun.build({
    entrypoints: [join(source, "app.tsx")],
    target: "browser",
    minify: true,
    plugins: [pictures],
    define: { "process.env.NODE_ENV": '"production"' },
  });
  if (!built.success) throw new Error(`The studio's page could not be built.\n${built.logs.join("\n")}`);
  await Bun.write(join(target, "app.js"), built.outputs[0]!);
  cpSync(join(source, "app.css"), join(target, "app.css"));
}
