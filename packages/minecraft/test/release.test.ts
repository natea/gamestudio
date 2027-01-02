import { afterAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addVersion, createProject, importPlan, openProject, type Provenance, useVersion } from "@studio/core";
import {
  changelogFor,
  currentVersion,
  disclosures,
  isVersion,
  makeModRelease,
  nextVersion,
  readInside,
  setLicense,
  testMod,
} from "../src/index.ts";
import { FakeGradle, resources, zip } from "./stand-ins.ts";

const base = mkdtempSync(join(tmpdir(), "mod-release-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

let root: string;
let gradle: FakeGradle;
beforeEach(async () => {
  root = (await createProject(base, resources, { kind: "minecraft", description: "A Minecraft mod with a fox whistle" })).root;
  gradle = new FakeGradle();
});
const target = () => join(root, "release");
const release = (version: string) => makeModRelease(root, target(), version, (folder) => testMod(gradle.run, folder));
const log = (text: string) => writeFileSync(join(root, "CHANGELOG.md"), text);

test("a release is one tested file with its version and changelog", async () => {
  setLicense(root, "MIT", "  Sam   Fox ");
  log("# Changes\n\n## 1.1.0\n\n- The whistle reaches further.\n\n## 1.0.0\n\n- First.\n");
  const made = await release("1.1.0");
  expect(made).toMatchObject({
    full: "1.1.0+26.4.1",
    minecraft: "26.4.1",
    changelog: "- The whistle reaches further.",
    license: "MIT",
    ownAssets: 0,
  });
  expect(readdirSync(target()).sort()).toEqual(["CHANGELOG.md", made.file].sort());
  const data = readFileSync(join(target(), made.file));
  expect(createHash("sha512").update(data).digest("hex")).toBe(made.sha512);
  const inside = JSON.parse((await readInside(join(target(), made.file), "fabric.mod.json"))!);
  expect(inside).toMatchObject({ version: "1.1.0+26.4.1", license: "MIT", authors: ["Sam Fox"] });
  expect(readFileSync(join(target(), "CHANGELOG.md"), "utf8")).not.toContain("First.");
  expect(currentVersion(root)).toBe("1.1.0");
});

const refused = async (version: string, reason: string) => {
  await expect(release(version)).rejects.toThrow(reason);
  expect(existsSync(target())).toBe(false);
  expect(currentVersion(root)).toBe("1.0.0");
  expect(readdirSync(root).filter((name) => name.startsWith(".export"))).toEqual([]);
};

test("a release without a license is refused", () => refused("1.0.0", "Choose a license first"));

test("a version the changelog doesn't mention is refused, with words to ask for it", async () => {
  setLicense(root, "ARR", "Sam");
  await refused("1.1.0", "Add version 1.1.0 to the changelog");
  log("## 1.1.0\n\n## 1.0.0\n\n- First.\n");
  await refused("1.1.0", "says nothing");
});

test("a failing test, two files or a wrong version inside the file make no release", async () => {
  setLicense(root, "ARR", "Sam");
  log("## 1.1.0\n\n- New.\n");
  gradle.server = { code: 1, log: "thing failed at 1, 2, 3! No fox\n= 3 GAME TESTS COMPLETE" };
  await refused("1.1.0", "No fox");
  const { id } = openProject(root) as { id: string };
  const fake = new FakeGradle();
  gradle = new FakeGradle();
  gradle.jar = (folder) => {
    fake.jar(folder);
    writeFileSync(join(folder, "build/libs/second.jar"), "");
  };
  await refused("1.1.0", "2 mod files");
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new Error("Not a mod");
  gradle.jar = (folder) => {
    fake.jar(folder);
    const [name] = readdirSync(join(folder, "build/libs"));
    writeFileSync(
      join(folder, "build/libs", name!),
      zip({ "fabric.mod.json": JSON.stringify({ id: info.minecraft.id, version: "1.0.0", license: "MIT" }) }),
    );
  };
  await refused("1.1.0", "says version 1.0.0 instead of 1.1.0+26.4.1");
  expect(id).toBeTruthy();
});

test("a failed release keeps the one before it", async () => {
  setLicense(root, "ARR", "Sam");
  const made = await release("1.0.0");
  await expect(release("2.0.0")).rejects.toThrow();
  expect(readdirSync(target())).toContain(made.file);
});

test("licenses need a name and are written out", () => {
  expect(() => setLicense(root, "ARR", " ")).toThrow("whose name");
  expect(() => setLicense(root, "GPL", "Sam")).toThrow("in the list");
  setLicense(root, "ARR", "Sam");
  expect(readFileSync(join(root, "LICENSE"), "utf8")).toContain("All rights reserved");
});

test("changelog entries are found by their exact version", () => {
  log("## [1.10.0] - 2027\n\nTen.\n\n## v1.1.0\n\nOne.\n");
  expect(changelogFor(root, "1.1.0")).toBe("One.");
  expect(changelogFor(root, "1.10.0")).toBe("Ten.");
  expect(changelogFor(root, "1.1")).toBeNull();
  expect(["1.1.0", "0.1.0-beta", "2.0.0-rc.1"].every(isVersion)).toBe(true);
  expect(["1.1", "1.1.0+26", "v1.1.0", "1.1.0; rm"].some(isVersion)).toBe(false);
});

test("the suggested version is the newest one in the changelog", () => {
  log("# Changelog\n\n## 1.1.0\n\nOne.\n\n## 1.0.0\n\nFirst.\n");
  expect(nextVersion(root)).toBe("1.1.0");
  log("# Changelog\n");
  expect(nextVersion(root)).toBe("1.0.0");
});

test("the disclosure names pictures only when the mod has its own", () => {
  expect(disclosures({ ownAssets: 0 }).map(({ name }) => name)).toEqual(["AI-generated code", "AI-generated text"]);
  expect(disclosures({ ownAssets: 2 })).toHaveLength(3);
});

const names = (made: Parameters<typeof disclosures>[0]) => disclosures(made).map(({ name }) => name);
const drawing = readFileSync(join(import.meta.dir, "../../core/test/pictures/fox.png"));
/** Plans a picture for each name, and puts one from that source in use. */
function pictures(wanted: Record<string, Provenance["source"] | null>) {
  setLicense(root, "ARR", "Sam");
  mkdirSync(join(root, "assets"), { recursive: true });
  const plan = Object.keys(wanted).map((id) => ({ id, use: { kind: "item", name: id }, purpose: id, description: id }));
  writeFileSync(join(root, "assets/plan.json"), JSON.stringify(plan));
  expect(importPlan(root)).toEqual([]);
  for (const [id, source] of Object.entries(wanted)) {
    if (!source) continue;
    addVersion(root, id, drawing, { source, date: "2027-01-01T00:00:00.000Z", models: [], steps: [] });
    useVersion(root, id, 1);
  }
}

test("a release with a stand-in is refused by name, before anything is tested", async () => {
  pictures({ gem: "generated", ring: null });
  await refused("1.0.0", "ring still has a stand-in");
  expect(gradle.asked).toEqual([]);
});

test.each([
  ["made by AI", { gem: "generated" }, { ownAssets: 0, aiPictures: 1 }, true],
  ["the user's own", { gem: "user" }, { ownAssets: 0, aiPictures: 0 }, false],
  ["both", { gem: "user", ring: "generated" }, { ownAssets: 0, aiPictures: 1 }, true],
] as const)("pictures that are %s are disclosed from the records", async (_, wanted, counts, ai) => {
  pictures(wanted);
  const made = await release("1.0.0");
  expect(made).toMatchObject(counts);
  expect(names(made)).toEqual(["AI-generated code", "AI-generated text", ...(ai ? ["AI-generated assets"] : [])]);
});

test("pictures of an older mod, without a record, still count as made by AI", async () => {
  pictures({ gem: "user" });
  const mod = openProject(root);
  const id = mod.kind === "minecraft" ? mod.minecraft.id : "";
  writeFileSync(join(root, `src/main/resources/assets/${id}/textures/item/old.png`), drawing);
  const made = await release("1.0.0");
  expect(made).toMatchObject({ ownAssets: 1, aiPictures: 0 });
  expect(names(made)).toContain("AI-generated assets");
});
