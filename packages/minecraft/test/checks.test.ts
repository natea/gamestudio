import { afterAll, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProject } from "@studio/core";
import { answerAgent, askStudio, buildMod, gradleProblem, testMod } from "../src/index.ts";
import { buildJar, FakeGradle, PASSED_SERVER, resources } from "./stand-ins.ts";

const base = mkdtempSync(join(tmpdir(), "mod-checks-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const { root } = await createProject(base, resources, { kind: "minecraft", description: "A Minecraft mod with a fox whistle" });
let gradle: FakeGradle;
beforeEach(() => {
  gradle = new FakeGradle();
});
const tested = () => testMod(gradle.run, root);

test("a mod passes on a server and in the game, with one file and its pictures", async () => {
  const result = await tested();
  expect(result).toMatchObject({ ok: true, problems: [], screenshots: ["0000_world.png"] });
  expect(result.file).toMatchObject({ version: "1.0.0+26.4.1", environment: "*" });
  expect(result.file!.sha512).toHaveLength(128);
  // Only the real game gets a screen.
  expect(gradle.asked).toEqual(["testFileOnServer", "testFileInGame on a screen"]);
  expect(existsSync(join(root, ".studio/playtest/0000_world.png"))).toBe(true);
});

test("a mod without tests is refused, before the game starts", async () => {
  gradle.server = { code: 0, log: PASSED_SERVER.replace("3 GAME", "1 GAME") };
  const result = await tested();
  expect(result.ok).toBe(false);
  expect(result.problems.join()).toContain("no server tests");
  expect(gradle.asked).toHaveLength(1);
});

test("a mod whose client test takes no picture is refused", async () => {
  gradle.screenshots = [];
  expect((await tested()).problems.join()).toContain("at least one screenshot");
});

test("a failed server test names the test", async () => {
  gradle.server = {
    code: 1,
    log: `[12:00:00] [Server thread/ERROR] (Minecraft) calls_foxes failed at 1, 2, 3! Fox did not come\n${PASSED_SERVER}`,
  };
  const { ok, problems } = await tested();
  expect(ok).toBe(false);
  expect(problems.join()).toContain("Fox did not come");
});

test("a broken recipe fails the mod, although the game itself carries on", async () => {
  gradle.server.log = `[12:00:00] [Worker-1/ERROR] (Minecraft) Couldn't parse data file 'fox_whistle:fox_whistle' from 'fox_whistle:recipe/fox_whistle.json'\ncom.google.gson.JsonParseException: No key result\n${PASSED_SERVER}`;
  const { ok, problems } = await tested();
  expect(ok).toBe(false);
  expect(problems.join()).toContain("recipe/fox_whistle.json");
  expect(problems.join()).toContain("No key result");
});

test("Minecraft's own complaints don't fail a mod", async () => {
  gradle.server.log = `[12:00:00] [main/ERROR] (Minecraft) Couldn't parse data file 'minecraft:thing'\n${PASSED_SERVER}`;
  expect((await tested()).ok).toBe(true);
});

test("a compile error is shown without Gradle's own words", async () => {
  const log =
    "> Task :compileJava FAILED\n/x/Mod.java:12: error: cannot find symbol\n  Foo foo;\n  ^\n  symbol: class Foo\n* Try:\n> Run with --stacktrace";
  gradle.build = { code: 1, log };
  expect(await buildMod(gradle.run, root)).toEqual({ ok: false, error: gradleProblem(log) });
  expect(gradleProblem(log)).toStartWith("/x/Mod.java:12: error: cannot find symbol");
  expect(gradleProblem(log)).not.toContain("--stacktrace");
});

test("old results never pass for new ones, and two mod files are refused", async () => {
  await tested();
  gradle.jar = () => {};
  expect(tested()).rejects.toThrow("no mod file");
  await Bun.sleep(50);
  gradle.jar = (folder) => {
    buildJar(folder);
    mkdirSync(join(folder, "build/libs"), { recursive: true });
    writeFileSync(join(folder, "build/libs/second.jar"), "");
  };
  expect(tested()).rejects.toThrow("2 mod files");
  await Bun.sleep(50);
});

test("an agent's command is answered by the studio, one at a time", async () => {
  const said: string[] = [];
  const wanted: string[] = [];
  const stop = answerAgent(
    root,
    async (what) => {
      wanted.push(what);
      return { ok: what === "build", text: `did ${what}` };
    },
    10,
  );
  const say = (text: string) => void said.push(text);
  expect(await askStudio(root, "build", { say, every: 10 })).toBe(0);
  expect(await askStudio(root, "playtest", { say, every: 10 })).toBe(1);
  stop();
  expect(wanted).toEqual(["build", "playtest"]);
  expect(said).toEqual(["did build", "did playtest"]);
});

test("without the studio, an agent's command says so instead of waiting for ever", async () => {
  const said: string[] = [];
  expect(await askStudio(root, "build", { say: (text) => void said.push(text), patience: 50, every: 10 })).toBe(1);
  expect(said.join()).toContain("isn't working on this mod");
});
