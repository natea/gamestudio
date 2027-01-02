import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openProject, StudioError } from "@studio/core";

/** Runs Gradle in a mod's folder, with the tools, limits and order of the workshop. `screen` gives it a screen nobody sees. */
export type Gradle = (
  root: string,
  tasks: string[],
  options: { screen?: boolean; signal?: AbortSignal },
) => Promise<{ code: number; log: string }>;

export interface ModFile {
  path: string;
  name: string;
  version: string;
  sha512: string;
  bytes: number;
  /** Where the mod runs, from its own description. */
  environment: string;
  license: string;
}

export interface ModTest {
  ok: boolean;
  problems: string[];
  file?: ModFile;
  /** Names inside `.studio/playtest/`. */
  screenshots: string[];
}

export const testFolder = (root: string) => join(root, ".studio", "playtest");

const tail = (text: string, most = 3000) => text.trim().slice(-most);

/** The part of Gradle's log that says what to fix. */
export function gradleProblem(log: string): string {
  const lines = log.split("\n").filter((line) => !/^(> Task .*|Calculating|Configuration|Reusing|To honour|Daemon will)/.test(line));
  const errors = lines.flatMap((line, at) => (/\berror: /.test(line) ? [lines.slice(at, at + 4).join("\n")] : []));
  if (errors.length) return errors.slice(0, 12).join("\n").slice(0, 4000);
  const wrong = lines.findIndex((line) => line.includes("What went wrong"));
  return wrong < 0
    ? tail(lines.join("\n"))
    : lines
        .slice(wrong, wrong + 25)
        .join("\n")
        .split("* Try:")[0]!
        .trim()
        .slice(0, 3000);
}

const clean = (line: string) => line.replace(/^(\[[^\]]*\]:?\s*)+(\([^)]*\)\s*)?/, "").trim();

/** Files of this mod the game could not read or find. The game only writes them in its log and carries on without them. */
export function ignoredFiles(log: string, mod: string): string[] {
  const lines = log.split("\n");
  const found = lines.flatMap((line, at) => {
    if (!new RegExp(`\\b${mod}\\b`).test(line)) return [];
    if (
      !/couldn't (parse|load)|failed to (parse|load|read)|unable to (load|parse|resolve)|missing|invalid|unknown registry|unbound|not found/i.test(
        line,
      )
    )
      return [];
    const reason = (lines[at + 1] ?? "").trim();
    return [`${clean(line)}${/exception|error/i.test(reason) ? ` ${reason}` : ""}`.slice(0, 500)];
  });
  return [...new Set(found)].slice(0, 10);
}

/** How many tests ran, without the one Minecraft brings itself. */
export function countTests(log: string): number {
  const found = log.match(/(\d+) GAME TESTS COMPLETE/);
  return found ? Number(found[1]) - 1 : 0;
}

const failedTests = (log: string) =>
  log
    .split("\n")
    .map(clean)
    .filter(
      (line) =>
        /\bfailed\b.*(!|:)|required tests failed|(Exception|Error): /i.test(line) &&
        !/realms|authlib|MinecraftClientHttp|user properties|server\.properties|^Execution failed for task/i.test(line),
    )
    .filter((line, at, all) => all.indexOf(line) === at)
    .slice(0, 12);

/** Reads one file inside a jar. */
export async function readInside(jar: string, name: string): Promise<string | null> {
  const run = Bun.spawn(["unzip", "-p", jar, name], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
  const text = await new Response(run.stdout).text();
  return (await run.exited) === 0 ? text : null;
}

/** The one mod file a build made, with what it says about itself. */
export async function findModFile(root: string): Promise<ModFile> {
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new StudioError("This project is not a Minecraft mod.");
  const folder = join(root, "build", "libs");
  const jars = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".jar")) : [];
  if (jars.length !== 1)
    throw new StudioError(
      jars.length
        ? `The build made ${jars.length} mod files (${jars.join(", ")}), and a mod must be one file.`
        : "The build made no mod file.",
    );
  const name = jars[0]!;
  const path = join(folder, name);
  const said = JSON.parse((await readInside(path, "fabric.mod.json")) ?? "{}") as Record<string, unknown>;
  if (said.id !== info.minecraft.id)
    throw new StudioError(
      `The mod's id must stay ${info.minecraft.id}, because worlds are saved with it. The build has ${said.id ?? "none"}.`,
    );
  const data = readFileSync(path);
  return {
    path,
    name,
    version: String(said.version ?? ""),
    sha512: createHash("sha512").update(data).digest("hex"),
    bytes: data.length,
    environment: String(said.environment ?? "*"),
    license: String(said.license ?? ""),
  };
}

/** Compiles the mod and its tests. */
export async function buildMod(gradle: Gradle, root: string, signal?: AbortSignal): Promise<{ ok: boolean; error?: string }> {
  rmSync(join(root, "build", "libs"), { recursive: true, force: true });
  const run = await gradle(root, ["jar", "testJar"], { signal });
  return run.code === 0 ? { ok: true } : { ok: false, error: gradleProblem(run.log) };
}

/**
 * Makes the mod file, runs the server tests with it, and plays the client test with it in the real game. Both use the file itself,
 * so what passed is exactly what the user downloads or releases.
 */
export async function testMod(gradle: Gradle, root: string, signal?: AbortSignal): Promise<ModTest> {
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new StudioError("This project is not a Minecraft mod.");
  const out = testFolder(root);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Old results must not pass for new ones.
  for (const old of ["build/libs", "build/run"]) rmSync(join(root, old), { recursive: true, force: true });
  const refuse = (...problems: string[]): ModTest => ({ ok: false, problems, screenshots: [] });
  const mod = info.minecraft.id;

  const server = await gradle(root, ["testFileOnServer"], { signal });
  writeFileSync(join(out, "server.log"), server.log);
  signal?.throwIfAborted();
  const ran = /GAME TESTS COMPLETE/.test(server.log);
  if (server.code !== 0 && !ran) {
    const started = /Starting minecraft|Loading \d+ mods/i.test(server.log);
    const why = started ? failedTests(server.log).join("\n") : "";
    return refuse(
      started
        ? `The game's server stopped with the mod:\n${why || tail(server.log, 1500)}`
        : `The build failed:\n${gradleProblem(server.log)}`,
    );
  }
  const unread = ignoredFiles(server.log, mod);
  if (server.code !== 0)
    return refuse(
      `A server test failed:\n${failedTests(server.log).join("\n")}`,
      ...unread.map((line) => `The game ignored a file: ${line}`),
    );
  if (unread.length) return refuse(...unread.map((line) => `The game ignored a file of this mod: ${line}`));
  if (countTests(server.log) < 1)
    return refuse("The mod has no server tests. Add a @GameTest method in src/gametest for each rule of the mod.");

  const client = await gradle(root, ["testFileInGame"], { screen: true, signal });
  writeFileSync(join(out, "client.log"), client.log);
  signal?.throwIfAborted();
  const shots = join(root, "build", "run", "fileInGame", "screenshots");
  const screenshots = existsSync(shots)
    ? readdirSync(shots)
        .filter((name) => /^[\w.-]+\.png$/.test(name))
        .sort()
    : [];
  for (const name of screenshots) cpSync(join(shots, name), join(out, name));
  if (client.code !== 0)
    return {
      ...refuse(`The test in the real game failed:\n${failedTests(client.log).join("\n") || gradleProblem(client.log)}`),
      screenshots,
    };
  const unseen = ignoredFiles(client.log, mod);
  if (unseen.length) return { ...refuse(...unseen.map((line) => `The game could not show a file of this mod: ${line}`)), screenshots };
  if (!/Running client gametest/.test(client.log) || !screenshots.length)
    return refuse("The mod has no test in the real game. ClientTests must play the mod and take at least one screenshot.");
  return { ok: true, problems: [], file: await findModFile(root), screenshots };
}
