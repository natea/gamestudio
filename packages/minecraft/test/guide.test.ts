import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MINECRAFT } from "@studio/core";
import { RULES_CHECKED, SKILLS, STEPS, STORE_RULES } from "../src/guide.ts";
import { top } from "./stand-ins.ts";

const vendored = readdirSync(join(top, "vendor/minecraft-skills/skills"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name)
  .sort();

test("every Minecraft skill is explained once", () => {
  const listed = SKILLS.map(({ skill }) => skill).sort();
  expect(vendored).toHaveLength(13);
  for (const name of vendored) expect({ name, entries: listed.filter((one) => one === name).length }).toEqual({ name, entries: 1 });
  expect(listed).toEqual(vendored);
});

test("skills the studio can't use say where they are useful", () => {
  for (const { skill, use, note } of SKILLS)
    if (use !== "builds") expect({ skill, note: (note ?? "").length > 20 }).toEqual({ skill, note: true });
  expect(SKILLS.find(({ skill }) => skill === "minecraft-essentials-ops")!.note).toContain("can't run or test servers");
});

test("the steps go from an idea to sharing, and tell the truth about stores", () => {
  expect(STEPS.map(({ title }) => title)).toEqual([
    "Describe your mod",
    "Ask for a change",
    "Play it in the studio",
    "Give it its own look",
    "Install Fabric on your computer",
    "Put the mod in the game",
    "Or use the CurseForge app",
    "Try it in a Creative world",
    "Share it",
  ]);
  const share = STEPS.at(-1)!.text.join(" ");
  for (const words of ["don't need a GitHub", "Modrinth doesn't list mods publicly when AI wrote them", "can't sell a mod"])
    expect(share).toContain(words);
  const app = STEPS[6]!.text.join(" ");
  for (const words of ["custom profile", "don't need the Fabric installer", "Fabric API", "Open Folder", "delete the old file"])
    expect(app).toContain(words);
  expect(STEPS[7]!.text.join(" ")).toContain("fox spawn egg");
  const play = STEPS[2]!.text.join(" ");
  for (const words of ["not even Minecraft", "Click the picture to play", "Escape", "Back to Game", "ten minutes"])
    expect(play).toContain(words);
  const look = STEPS[3]!.text.join(" ");
  for (const words of ["made by AI", "Use my own file", "16×16", "32×32", "can't be made yet"]) expect(look).toContain(words);
  expect(RULES_CHECKED).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(STORE_RULES).toHaveLength(3);
});

test("the guide works in a browser, and our own skill is for the version mods are made for", () => {
  expect(readFileSync(join(top, "packages/minecraft/src/guide.ts"), "utf8")).not.toMatch(/^import /m);
  expect(readdirSync(join(top, "skills"))).toEqual([`minecraft-fabric-${MINECRAFT.version.split(".").slice(0, 2).join("-")}`]);
});
