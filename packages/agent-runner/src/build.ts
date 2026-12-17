import { existsSync } from "node:fs";
import { join } from "node:path";
import { cleanEnv, runProgram } from "./process.ts";

/** The studio's own program, which also acts as Bun, so users don't have to install it. */
const bun = (...args: string[]) => [process.execPath, ...args];
const env = () => cleanEnv({ BUN_BE_BUN: "1" });

export async function installPackages(root: string, signal?: AbortSignal): Promise<{ ok: boolean; error?: string }> {
  if (existsSync(join(root, "node_modules", ".bin"))) return { ok: true };
  const run = await runProgram(bun("install"), { cwd: root, env: env(), signal });
  return run.code === 0 ? { ok: true } : { ok: false, error: `The game's libraries could not be installed. ${run.err.trim().slice(-600)}` };
}

export async function buildGame(root: string, signal?: AbortSignal): Promise<{ ok: boolean; error?: string }> {
  const installed = await installPackages(root, signal);
  if (!installed.ok) return installed;
  const limit = AbortSignal.timeout(180000);
  // --bun runs the build tools in Bun even when Node.js is not installed.
  const run = await runProgram(bun("--bun", "run", "build"), {
    cwd: root,
    env: env(),
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  if (run.code === 0) return { ok: true };
  return { ok: false, error: limit.aborted ? "The build took longer than three minutes." : `${run.out}\n${run.err}`.trim().slice(-3000) };
}
