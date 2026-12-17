import { join } from "node:path";
import { playtest } from "./playtest.ts";

/** The `playtest` command the coding agent runs inside a project. */
export async function playtestCommand(root: string, build: (root: string) => Promise<{ ok: boolean; error?: string }>): Promise<number> {
  const built = await build(root);
  if (!built.ok) {
    console.log(`The build failed:\n${built.error}`);
    return 1;
  }
  const report = await playtest(join(root, "dist"), { out: join(root, ".playtest") });
  console.log(
    report.ok
      ? `The game passed. It runs at ${report.fps} frames per second.`
      : `The game failed:\n${report.problems.map((problem) => `- ${problem}`).join("\n")}`,
  );
  if (report.responded.length) console.log(`Keys changed: ${report.responded.slice(0, 10).join(", ")}`);
  if (report.screenshots.length) console.log(`Look at these screenshots before you finish: ${report.screenshots.join(", ")}`);
  return report.ok ? 0 : 1;
}
