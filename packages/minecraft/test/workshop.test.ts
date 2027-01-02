import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askStudio, linuxSupport, Workshop, type WorkshopOptions } from "../src/index.ts";
import { FakeStage } from "./fake-stage.ts";
import { FakeGradle, resources } from "./stand-ins.ts";

const ends: (() => void)[] = [];
afterEach(() => {
  for (const end of ends.splice(0)) end();
});

async function workshop(options: Partial<WorkshopOptions> = {}) {
  const folder = options.folder ?? join(mkdtempSync(join(tmpdir(), "workshop-")), "minecraft");
  if (!options.folder) ends.push(() => rmSync(join(folder, ".."), { recursive: true, force: true }));
  const fetched: string[] = [];
  const answer = options.fetch ?? (async () => new Response("not Java"));
  const gradle = new FakeGradle();
  const made = new Workshop({
    folder,
    resources,
    gradle: gradle.run,
    support: async () => ({ ok: true, reason: "" }),
    freeBytes: () => 50e9,
    ...options,
    fetch: (url, signal) => {
      fetched.push(url);
      return answer(url, signal);
    },
  });
  await made.start();
  return { made, folder, fetched, gradle };
}

test("nothing is downloaded or made before the user agrees", async () => {
  const { made, folder, fetched, gradle } = await workshop();
  expect(made.state()).toMatchObject({ supported: true, ready: false, stage: "", error: "" });
  expect(made.state().downloads.length).toBeGreaterThan(2);
  expect(fetched).toEqual([]);
  expect(gradle.asked).toEqual([]);
  expect(existsSync(folder)).toBe(false);
  expect(made.code).toBeUndefined();
});

test("a download that isn't the expected file is deleted and not used", async () => {
  const { made, folder } = await workshop();
  expect(made.setup()).rejects.toThrow("not the file");
  await Bun.sleep(200);
  expect(made.state()).toMatchObject({ ready: false, stage: "" });
  expect(made.state().error).toContain("nothing was installed");
  expect(readdirSync(folder)).toEqual([]);
});

test("a full disk stops the setup before any download", async () => {
  const { made, fetched } = await workshop({ freeBytes: () => 1.2e9 });
  await expect(made.setup()).rejects.toThrow("1.2 GB free");
  expect(fetched).toEqual([]);
});

test("a download that breaks off leaves nothing behind and can be tried again", async () => {
  let tries = 0;
  const { made, folder } = await workshop({
    fetch: async () => {
      tries++;
      let sent = false;
      const body = new ReadableStream({
        pull(stream) {
          if (sent) stream.error(new Error("cut off"));
          else stream.enqueue(new TextEncoder().encode("half"));
          sent = true;
        },
      });
      return new Response(body);
    },
  });
  await expect(made.setup()).rejects.toThrow("Java");
  expect(readdirSync(folder)).toEqual([]);
  await expect(made.setup()).rejects.toThrow("Java");
  expect(tries).toBe(2);
});

test("a server that refuses is named", async () => {
  const { made } = await workshop({ fetch: async () => new Response("", { status: 503 }) });
  await expect(made.setup()).rejects.toThrow("github.com did not send the file (503)");
});

test("a file with the right hash that can't be unpacked installs nothing", async () => {
  const java = { url: "https://example.org/java", sha256: createHash("sha256").update("not Java").digest("hex") };
  const { made, folder } = await workshop({ java });
  await expect(made.setup()).rejects.toThrow("could not be unpacked");
  expect(existsSync(join(folder, "java"))).toBe(false);
});

test("tools from before live play stay usable, and only the missing program is asked for", async () => {
  const data = "not Selkies";
  const sha256 = createHash("sha256").update(data).digest("hex");
  const folder = mkdtempSync(join(tmpdir(), "older-"));
  ends.push(() => rmSync(folder, { recursive: true, force: true }));
  const first = await workshop({ folder });
  const { MINECRAFT } = await import("@studio/core");
  writeFileSync(join(folder, "ready.json"), JSON.stringify({ setup: JSON.stringify({ ...MINECRAFT, java: "25.0.5.1+2" }) }));
  const state = first.made.state();
  expect(state).toMatchObject({ ready: true, playable: false });
  expect(state.downloads.map(({ name }) => name).join()).toStartWith("Selkies");
  expect(first.fetched).toEqual([]);

  await expect(first.made.setup()).rejects.toThrow("The Selkies download is not the file");
  expect(first.fetched).toHaveLength(1);
  expect(first.made.state()).toMatchObject({ ready: true, playable: false });
  expect(readdirSync(folder)).toEqual(["ready.json"]);
  const broken = await workshop({ folder, selkies: { url: "https://example.org/s", sha256 }, fetch: async () => new Response(data) });
  await expect(broken.made.setup()).rejects.toThrow("Selkies could not be unpacked");

  const packed = join(folder, "..", `selkies-${process.pid}.tar.gz`);
  ends.push(() => rmSync(packed, { force: true }));
  const inside = mkdtempSync(join(tmpdir(), "selkies-"));
  ends.push(() => rmSync(inside, { recursive: true, force: true }));
  mkdirSync(join(inside, "selkies-9", "bin"), { recursive: true });
  writeFileSync(join(inside, "selkies-9", "bin", "selkies"), "program");
  expect(Bun.spawnSync(["tar", "-czf", packed, "-C", inside, "selkies-9"]).exitCode).toBe(0);
  const bytes = await Bun.file(packed).bytes();
  const good = { url: "https://example.org/s", sha256: createHash("sha256").update(bytes).digest("hex") };
  const stage = new FakeStage();
  const now = await workshop({ folder, selkies: good, fetch: async () => new Response(bytes), stage });
  await now.made.setup();
  expect(now.made.state()).toMatchObject({ ready: true, playable: true });
  expect(now.gradle.asked).toEqual([]);
  expect(existsSync(join(folder, "selkies", "bin", "selkies"))).toBe(true);
  expect(readFileSync(join(folder, "player", "gradle.properties"), "utf8")).toContain("minecraft_version=26.4.1");
  expect(readFileSync(join(folder, "player", "build.gradle"), "utf8")).toContain("quickPlaySingleplayer");

  // The next studio first ends what this one may have left running.
  await workshop({ folder, stage });
  expect(stage.cleaned).toBe(1);
});

test("an unsupported computer says why, and sets nothing up", async () => {
  expect((await linuxSupport("darwin")).reason).toContain("Linux");
  const { made, fetched } = await workshop({ support: () => linuxSupport("darwin") });
  expect(made.state()).toMatchObject({ supported: false, ready: false });
  await expect(made.setup()).rejects.toThrow("Linux");
  expect(fetched).toEqual([]);
});

test("one build or test runs at a time", async () => {
  const { made, gradle, folder } = await workshop();
  const { createProject } = await import("@studio/core");
  const { root } = await createProject(join(folder, "mods"), resources, { kind: "minecraft", description: "A Minecraft mod with a lamp" });
  const going = new AbortController().signal;
  let now = 0;
  let most = 0;
  gradle.before = async () => {
    most = Math.max(most, ++now);
    await Bun.sleep(30);
    now--;
  };
  const results = await Promise.all([made.checks.build(root, going), made.checks.build(root, going), made.checks.playtest(root)]);
  expect(results.every(({ ok }) => ok)).toBe(true);
  expect(most).toBe(1);
  // A wait in the queue can be stopped too.
  const stop = new AbortController();
  const waiting = [made.checks.build(root, going), made.checks.build(root, stop.signal)];
  stop.abort();
  const [first, second] = await Promise.allSettled(waiting);
  expect(first!.status).toBe("fulfilled");
  expect(second!.status).toBe("rejected");
});

test("the agent's tests see the stand-in of a planned picture, and hear what is wrong with the list", async () => {
  const { made, gradle, folder } = await workshop();
  const { createProject, openProject } = await import("@studio/core");
  const { root } = await createProject(join(folder, "mods"), resources, { kind: "minecraft", description: "A Minecraft mod with a ruby" });
  const info = openProject(root);
  const picture = join(root, `src/main/resources/assets/${info.kind === "minecraft" ? info.minecraft.id : ""}/textures/item/ruby.png`);
  const plan = (name: string) => {
    mkdirSync(join(root, "assets"), { recursive: true });
    const ruby = { id: "ruby", use: { kind: "item", name }, purpose: "The ruby", description: "A red gem" };
    writeFileSync(join(root, "assets/plan.json"), JSON.stringify([ruby]));
  };
  const seen: boolean[] = [];
  gradle.before = async () => void seen.push(existsSync(picture));
  const stop = made.help(root);
  ends.push(stop);
  const said: string[] = [];
  const ask = () => askStudio(root, "playtest", { say: (text) => void said.push(text), every: 20 });

  plan("Ruby Gem");
  expect(await ask()).toBe(1);
  expect(said.join("\n")).toContain("The list of pictures needs a change first");
  expect(gradle.asked).toEqual([]);

  plan("ruby");
  expect(await ask()).toBe(0);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every(Boolean)).toBe(true);
});
