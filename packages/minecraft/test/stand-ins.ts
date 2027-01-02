import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { crc32 } from "node:zlib";
import { openProject } from "@studio/core";
import type { Gradle } from "../src/index.ts";

export const top = join(import.meta.dir, "../../..");
export const resources = {
  templates: join(top, "templates"),
  skills: join(top, "vendor/gamedev-skills"),
  minecraftSkills: join(top, "vendor/minecraft-skills"),
  studioSkills: join(top, "skills"),
};

/** A zip file with uncompressed files in it, which is all a stand-in for a mod file needs. */
export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const title = Buffer.from(name);
    const data = Buffer.from(text);
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(20, 0);
    facts.writeUInt32LE(crc32(data), 10);
    facts.writeUInt32LE(data.length, 14);
    facts.writeUInt32LE(data.length, 18);
    facts.writeUInt16LE(title.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    parts.push(Buffer.from("PK\x03\x04"), facts, title, data);
    list.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), facts, place, title);
    at += 30 + title.length + data.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(list.length / 5, 4);
  end.writeUInt16LE(list.length / 5, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, directory, Buffer.from("PK\x05\x06"), end]);
}

// One green pixel.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const put = (path: string, data: string | Buffer) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
};

/** Builds the mod file the way the template does: with the version and license its own files name. */
export function buildJar(root: string) {
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new Error("Not a mod");
  const version = readFileSync(join(root, "gradle.properties"), "utf8").match(/^mod_version=(.*)$/m)![1];
  const mod = JSON.parse(readFileSync(join(root, "src/main/resources/fabric.mod.json"), "utf8"));
  const full = `${version}+${info.minecraft.version}`;
  put(
    join(root, `build/libs/${info.id}-${full}.jar`),
    zip({ "fabric.mod.json": JSON.stringify({ ...mod, version: full }), "code.txt": info.description }),
  );
}

export const PASSED_SERVER =
  "Starting minecraft server\n[Server thread/INFO] (Minecraft) ========= 3 GAME TESTS COMPLETE IN 1.2 s =========";
export const PASSED_CLIENT = "[Render thread/INFO] Running client gametest";

/** Gradle without Java or Minecraft. Each of its answers can be changed, and it writes down what it was asked. */
export class FakeGradle {
  asked: string[] = [];
  server = { code: 0, log: PASSED_SERVER };
  client = { code: 0, log: PASSED_CLIENT };
  build = { code: 0, log: "" };
  screenshots = ["0000_world.png"];
  jar: (root: string) => void = buildJar;
  before: (root: string, tasks: string[]) => Promise<void> | void = () => {};
  run: Gradle = async (root, tasks, { screen }) => {
    this.asked.push(`${tasks.join(" ")}${screen ? " on a screen" : ""}`);
    await this.before(root, tasks);
    if (tasks.includes("testFileInGame")) {
      for (const name of this.screenshots) put(join(root, "build/run/fileInGame/screenshots", name), PNG);
      return this.client;
    }
    if (this.build.code) return this.build;
    this.jar(root);
    return tasks.includes("testFileOnServer") ? this.server : this.build;
  };
}
