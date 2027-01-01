import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chooseSecrets, FileSecrets, Home, type SecretStore } from "../src/home.ts";
import { MemorySecrets } from "./setup.ts";

test.skipIf(process.platform === "win32")("the agent's commands are found again after a shell has reset PATH", () => {
  const folder = new Home(mkdtempSync(join(tmpdir(), "studio's home-"))).tools(["studio"]);
  const run = Bun.spawnSync(["/bin/sh", "-c", '. "$0"; command -v playtest', join(folder, "path.sh")], { env: { PATH: "/usr/bin:/bin" } });
  expect(run.stdout.toString().trim()).toBe(join(folder, "playtest"));
});

test("the studio's link keeps its key until the key is deleted", () => {
  const folder = mkdtempSync(join(tmpdir(), "studio-home-"));
  const key = new Home(folder).linkKey();
  expect(key).toMatch(/^[\w-]{32}$/);
  expect(new Home(folder).linkKey()).toBe(key);
  if (process.platform !== "win32") expect(statSync(join(folder, "link-key")).mode & 0o777).toBe(0o600);
  rmSync(join(folder, "link-key"));
  expect(new Home(folder).linkKey()).not.toBe(key);
});

const newFolder = () => mkdtempSync(join(tmpdir(), "studio-secrets-"));

test("the file keeps secrets for its own user only, and forgets a deleted one", async () => {
  const folder = newFolder();
  const secrets = new FileSecrets(folder);
  expect(await secrets.get("host")).toBeNull();
  await secrets.set("host", "one");
  await secrets.set("host", "two");
  await secrets.set("toString", "three");
  expect(await new FileSecrets(folder).get("host")).toBe("two");
  await secrets.set("host", null);
  expect(await secrets.get("host")).toBeNull();
  expect(await secrets.get("toString")).toBe("three");
  expect(await secrets.get("constructor")).toBeNull();
  // Nothing is left behind from writing it.
  expect(readdirSync(folder)).toEqual(["secrets.json"]);
  if (process.platform !== "win32") {
    expect(statSync(join(folder, "secrets.json")).mode & 0o777).toBe(0o600);
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  }
});

test("a keychain that works is used, and is left as it was", async () => {
  const folder = newFolder();
  const store = new MemorySecrets();
  expect(await chooseSecrets(folder, { store })).toEqual({ secrets: store, secretsIn: "keychain" });
  expect(store.values.size).toBe(0);
  expect(existsSync(join(folder, "secrets.json"))).toBe(false);
});

test("the file is used when the keychain fails, is locked, or does not answer", async () => {
  const fails = async () => {
    throw new Error("no keychain");
  };
  const never = () => new Promise<never>(() => {});
  const broken: SecretStore[] = [
    { get: fails, set: fails },
    // As on a server where nobody is logged in: reading answers, saving is refused.
    { get: async () => null, set: fails },
    { get: never, set: never },
  ];
  for (const store of broken) {
    const { secrets, secretsIn } = await chooseSecrets(newFolder(), { store, seconds: 0.1 });
    expect(secretsIn).toBe("file");
    await secrets.set("key", "kept");
    expect(await secrets.get("key")).toBe("kept");
  }
});

test("a file with secrets stays in use when a keychain appears, and the file can be asked for", async () => {
  const folder = newFolder();
  await new FileSecrets(folder).set("key", "kept");
  const { secrets } = await chooseSecrets(folder, { store: new MemorySecrets() });
  expect(await secrets.get("key")).toBe("kept");
  process.env.GAMESTUDIO_SECRETS = "file";
  try {
    expect((await chooseSecrets(newFolder(), { store: new MemorySecrets() })).secretsIn).toBe("file");
  } finally {
    delete process.env.GAMESTUDIO_SECRETS;
  }
});

test("a studio told its games folder never uses another one", () => {
  const home = new Home(newFolder());
  home.save({ ...home.load(), projects: "/real/Games" });
  process.env.GAMESTUDIO_GAMES = "/dev/Games";
  try {
    expect(home.load().projects).toBe("/dev/Games");
    expect(new Home(newFolder()).load().projects).toBe("/dev/Games");
  } finally {
    delete process.env.GAMESTUDIO_GAMES;
  }
  expect(home.load().projects).toBe("/real/Games");
});

test("the last backup is read from the file the backup writes", () => {
  const home = new Home(newFolder());
  expect(home.lastBackup()).toBeNull();
  writeFileSync(join(home.folder, "last-backup"), "2026-12-31T03:00:00Z\n");
  expect(home.lastBackup()).toBe("2026-12-31T03:00:00.000Z");
  writeFileSync(join(home.folder, "last-backup"), "nonsense");
  expect(home.lastBackup()).toBeNull();
});
