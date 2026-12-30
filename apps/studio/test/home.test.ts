import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Home } from "../src/home.ts";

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
