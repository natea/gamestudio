/** Starts a packaged studio the way a new user would, in an empty home folder and without Bun on the path. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import info from "../apps/studio/package.json";

const target = process.argv[2] ?? `${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
const folder = join(import.meta.dir, "../release", `game-studio-${info.version}-${target}`);
const program = join(folder, target.startsWith("windows") ? "game-studio.exe" : "game-studio");
const home = mkdtempSync(join(tmpdir(), "clean-home-"));
const path = process.platform === "win32" ? process.env.PATH! : "/usr/bin:/bin";
const child = Bun.spawn([program, "--no-open"], {
  cwd: home,
  env: {
    ...(process.platform === "win32" ? process.env : {}),
    PATH: path,
    HOME: home,
    USERPROFILE: home,
    GAMESTUDIO_HOME: join(home, "settings"),
  },
  stdout: "pipe",
  stderr: "inherit",
});
try {
  let text = "";
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  const limit = setTimeout(() => child.kill(), 60000);
  while (!/http:\S+/.test(text)) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`The studio did not start. ${text}`);
    text += decoder.decode(value);
  }
  clearTimeout(limit);
  const link = new URL(/http:\S+/.exec(text)![0]);
  const ask = async (where: string) => {
    const answer = await fetch(new URL(where, link), { headers: { "x-studio-token": link.hash.slice(1) } });
    if (!answer.ok) throw new Error(`${where} answered ${answer.status}.`);
    return answer.text();
  };
  if (!(await ask("/app.js")).length || !(await ask("/app.css")).length) throw new Error("The page is empty.");
  await Bun.sleep(1500);
  const state = JSON.parse(await ask("/api/state")) as { agent: { ready: boolean; reason: string } | null };
  // This home has no coding agent, so the studio must say how to get one.
  if (!state.agent?.ready && !state.agent?.reason.includes("claude")) throw new Error("It does not explain the missing coding agent.");
  console.log(`${target} starts and serves its page. Coding agent: ${state.agent?.ready ? "found" : "explained"}.`);
} finally {
  child.kill();
  await child.exited;
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
