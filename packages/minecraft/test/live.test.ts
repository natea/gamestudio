import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crashReason, HOT, LiveGame, playFolder } from "../src/index.ts";
import { FakeStage } from "./fake-stage.ts";
import { top, zip } from "./stand-ins.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

function setup(options: ConstructorParameters<typeof LiveGame>[2] = {}) {
  const folder = mkdtempSync(join(tmpdir(), "live-"));
  const stage = new FakeStage();
  const live = new LiveGame(stage, join(top, "templates/play/world"), { everySeconds: 0.02, ...options });
  ends.push(
    () => rmSync(folder, { recursive: true, force: true }),
    () => live.stop(),
  );
  const root = join(folder, "fox");
  mkdirSync(root, { recursive: true });
  const file = (version: string, things = ["whistle"]) => {
    const path = join(folder, `fox-${version}.jar`);
    writeFileSync(path, zip(Object.fromEntries([["v.txt", version], ...things.map((one) => [`assets/fox/items/${one}.json`, "{}"])])));
    return { path, version, sha512: version };
  };
  const world = join(playFolder(root), "saves", "world");
  const until = async (phase: string) => {
    for (const end = Date.now() + 5000; live.state()?.phase !== phase; await Bun.sleep(5))
      if (Date.now() > end) throw new Error(`Waited for ${phase}: ${JSON.stringify(live.state())}`);
  };
  return { stage, live, root, file, world, until };
}

test("a mod starts in its own flat Creative world, and the world stays", async () => {
  const { stage, live, root, file, world } = setup();
  expect(live.state()).toBeNull();
  expect(live.socket).toBeNull();
  await live.play("fox", root, file("1.0.0"));
  expect(live.state()).toMatchObject({ project: "fox", phase: "playing", version: "1.0.0", kept: "" });
  expect(live.socket).toBeTruthy();
  expect(existsSync(join(world, "level.dat"))).toBe(true);
  expect(readFileSync(join(playFolder(root), "options.txt"), "utf8")).toContain("pauseOnLostFocus:false");
  writeFileSync(join(world, "house"), "built");
  await live.stop();
  expect(live.state()).toMatchObject({ phase: "stopped", why: "" });
  expect(live.socket).toBeNull();
  await live.play("fox", root, file("1.0.0"));
  expect(readFileSync(join(world, "house"), "utf8")).toBe("built");
  expect(stage.games).toHaveLength(2);

  await live.play("fox", root, file("1.0.0"), { fresh: true });
  expect(existsSync(join(world, "house"))).toBe(false);
  expect(existsSync(join(world, "level.dat"))).toBe(true);
});

test("a new version replaces the old one in the same world, and the screen stays", async () => {
  const { stage, live, root, file, world } = setup();
  await live.play("fox", root, file("1.0.0"));
  writeFileSync(join(world, "house"), "built");
  const { socket } = live;
  const next = live.replace("fox", root, file("1.1.0", ["whistle", "lamp"]));
  expect(live.state()).toMatchObject({ phase: "restarting", version: "1.1.0" });
  await next;
  expect(live.state()).toMatchObject({ phase: "playing", version: "1.1.0", kept: "" });
  expect(stage.games[0]!.stops).toBeGreaterThan(0);
  expect(stage.games[1]!.jar.toString("latin1")).toContain("1.1.0");
  expect(existsSync(join(world, "house"))).toBe(true);
  expect(stage.screens).toBe(1);
  expect(live.socket).toBe(socket);
  expect(stage.most).toBe(1);
});

test("nothing starts by itself when a mod isn't being played", async () => {
  const { stage, live, root, file } = setup();
  await live.replace("fox", root, file("1.0.0"));
  await live.play("fox", root, file("1.0.0"));
  await live.stop();
  await live.replace("fox", root, file("1.1.0"));
  expect(stage.games).toHaveLength(1);
});

test("a version without an item the world may hold gets a copy of the world first, and only the newest are kept", async () => {
  const { live, root, file, world } = setup();
  const saves = join(world, "..");
  await live.play("fox", root, file("1.1.0", ["whistle", "lamp"]));
  writeFileSync(join(world, "house"), "built");
  await live.replace("fox", root, file("1.0.0"));
  const { kept } = live.state()!;
  expect(kept).toContain("1.1.0");
  expect(readFileSync(join(saves, kept, "house"), "utf8")).toBe("built");
  for (const day of ["01", "02", "03"]) mkdirSync(join(saves, `before 2026-01-${day} 10.00.00 (1.0.0)`));
  await live.replace("fox", root, file("2.0.0", []));
  expect(readdirSync(saves).filter((name) => name.startsWith("before "))).toHaveLength(3);
  expect(existsSync(join(saves, kept))).toBe(true);
});

test("one game runs at a time, and what was asked last wins", async () => {
  const { stage, live, root, file, until } = setup();
  stage.joins = false;
  stage.saving = 30;
  void live.play("fox", root, file("1.0.0"));
  while (!stage.games.length) await Bun.sleep(5);
  void live.replace("fox", root, file("1.1.0"));
  void live.replace("fox", root, file("1.2.0"));
  while (stage.games.length < 2) await Bun.sleep(5);
  stage.games[1]!.join();
  await until("playing");
  // The version in the middle was never started.
  expect(stage.games.map((game) => game.jar.toString("latin1").match(/1\.\d\.0/)![0])).toEqual(["1.0.0", "1.2.0"]);

  const other = join(root, "..", "lamp");
  mkdirSync(other);
  const next = live.play("lamp", other, file("3.0.0"));
  while (stage.games.length < 3) await Bun.sleep(5);
  stage.games[2]!.join();
  await next;
  expect(live.state()).toMatchObject({ project: "lamp", phase: "playing" });
  expect(stage.most).toBe(1);
});

test("stopping during the start leaves nothing running", async () => {
  const { stage, live, root, file } = setup();
  stage.joins = false;
  void live.play("fox", root, file("1.0.0"));
  while (!stage.games.length) await Bun.sleep(5);
  await live.stop();
  expect(live.state()).toMatchObject({ phase: "stopped" });
  expect(stage.now).toBe(0);
  expect(live.socket).toBeNull();
});

const REPORT = `---- Minecraft Crash Report ----
// Who set us up the TNT?

Time: 2027-01-02 02:00:00
Description: Ticking player

java.lang.NullPointerException: Cannot invoke "Fox.sit()" because "fox" is null
	at knot//fox.Whistle.use(Whistle.java:42)
	at knot//net.minecraft.world.item.ItemStack.use(ItemStack.java:400)
Caused by: java.lang.IllegalStateException: no fox
	at knot//fox.Whistle.find(Whistle.java:50)

A detailed walkthrough of the error, its code path and all known details is as follows:
`;

test("a crash shows its reason, and the same version can start again", async () => {
  const { stage, live, root, file, until } = setup();
  await live.play("fox", root, file("1.0.0"));
  const reports = join(playFolder(root), "crash-reports");
  mkdirSync(reports);
  writeFileSync(join(reports, "crash-1.txt"), REPORT);
  stage.games[0]!.end(255);
  await until("failed");
  expect(live.state()!.why).toBe("The game crashed.");
  expect(live.state()!.reason).toStartWith('java.lang.NullPointerException: Cannot invoke "Fox.sit()"');
  expect(live.state()!.reason).toContain("Whistle.java:42");
  expect(live.state()!.reason).toContain("Caused by: java.lang.IllegalStateException: no fox");
  expect(live.state()!.reason).not.toContain("walkthrough");
  expect(live.socket).toBeNull();
  await live.play("fox", root, file("1.0.0"));
  expect(live.state()).toMatchObject({ phase: "playing", why: "", reason: "" });
  expect(existsSync(reports)).toBe(false);
});

test("a game that never gets to the world says what stopped it", async () => {
  const { stage, live, root, file, until } = setup({ startSeconds: 0.2 });
  stage.joins = false;
  void live.play("fox", root, file("1.0.0"));
  while (!stage.games.length) await Bun.sleep(5);
  stage.games[0]!.end(
    1,
    "[Download-2/ERROR]: com.mojang.realmsclient.exception.RealmsServiceException: Realms\n[main/ERROR]: Incompatible mods found!\n",
  );
  await until("failed");
  expect(live.state()!.why).toContain("before you were in the world");
  expect(live.state()!.reason).toContain("Incompatible mods found!");
  expect(live.state()!.reason).not.toContain("Realms");
  await live.play("fox", root, file("1.0.0"));
  expect(live.state()).toMatchObject({ phase: "failed", why: "The game took too long to open the world." });
  expect(stage.now).toBe(0);
});

test("leaving the game from its own menu is not a crash", async () => {
  const { stage, live, root, file, until } = setup();
  await live.play("fox", root, file("1.0.0"));
  stage.games[0]!.end(0);
  await until("stopped");
  expect(live.state()).toMatchObject({ why: "You left the game.", reason: "" });
});

test("a game nobody plays is saved and stopped, and playing keeps it on", async () => {
  const { live, root, file, until } = setup({ idleSeconds: 0.3 });
  await live.play("fox", root, file("1.0.0"));
  for (let i = 0; i < 10; i++) {
    live.touch();
    await Bun.sleep(50);
  }
  expect(live.state()!.phase).toBe("playing");
  await until("stopped");
  expect(live.state()!.why).toContain("Nobody played for 10 minutes");
});

test("a hot computer stops the game, and refuses to start one", async () => {
  const { stage, live, root, file, until } = setup();
  await live.play("fox", root, file("1.0.0"));
  stage.degrees = HOT;
  await until("stopped");
  expect(live.state()!.why).toContain(`too hot (${HOT} °C)`);
  expect(stage.games[0]!.stops).toBeGreaterThan(0);
  await live.play("fox", root, file("1.0.0"));
  expect(live.state()).toMatchObject({ phase: "failed" });
  expect(live.state()!.why).toContain("too hot to start");
  expect(stage.games).toHaveLength(1);
  // Where the temperature can't be read, the game still runs.
  stage.degrees = null;
  await live.play("fox", root, file("1.0.0"));
  expect(live.state()!.phase).toBe("playing");
});

test("a screen that breaks ends the game, and a new studio ends what an old one left", async () => {
  const { stage, live, root, file, until } = setup();
  await live.start();
  expect(stage.cleaned).toBe(1);
  await live.play("fox", root, file("1.0.0"));
  stage.screenEnds();
  await until("failed");
  expect(live.state()!.why).toContain("picture of the game stopped");
  expect(stage.now).toBe(0);
});

test("a log without an error gives its last lines", () => {
  expect(crashReason("[main/INFO]: Loading\n[main/INFO]: Done\n")).toBe("Loading\nDone");
});
