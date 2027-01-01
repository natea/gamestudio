import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { changedFiles, hashes, SOURCES, vendorFolder } from "./vendor-skills.ts";

for (const source of SOURCES) {
  const folder = vendorFolder(source);
  const pin = JSON.parse(readFileSync(join(folder, "pin.json"), "utf8")) as { commit: string; files: Record<string, string> };

  test(`${source.name} matches the pinned commit exactly`, () => {
    expect(pin.commit).toBe(source.commit);
    expect(changedFiles(pin.files, hashes(folder))).toEqual([]);
  });

  test(`${source.name} has its license, and every skill has its instructions`, () => {
    for (const file of source.licenses) expect(existsSync(join(folder, file))).toBe(true);
    const names = readdirSync(join(folder, "skills"));
    expect(names.sort()).toEqual(source.skills.map((skill) => skill.split("/").at(-1)!).sort());
    for (const skill of names) expect(existsSync(join(folder, "skills", skill, "SKILL.md"))).toBe(true);
  });
}

test("a changed, missing or added file is named", () => {
  const pinned = { "skills/a/SKILL.md": "1", "skills/b/SKILL.md": "2" };
  expect(changedFiles(pinned, { "skills/a/SKILL.md": "9", "skills/c/SKILL.md": "3" })).toEqual([
    "skills/a/SKILL.md",
    "skills/b/SKILL.md",
    "skills/c/SKILL.md",
  ]);
});

test("there are thirteen Minecraft skills", () => {
  expect(SOURCES.find((source) => source.name === "minecraft-skills")!.skills.length).toBe(13);
});
