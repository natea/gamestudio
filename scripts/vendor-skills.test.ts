import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pin from "../vendor/gamedev-skills/pin.json";
import { COMMIT, hashes, VENDOR } from "./vendor-skills.ts";

test("vendored skills match the pinned commit exactly", () => {
  expect(pin.commit).toBe(COMMIT);
  expect(hashes()).toEqual(pin.files);
});

test("the license and notice travel with the skills, and every skill has its instructions", () => {
  expect(existsSync(join(VENDOR, "LICENSE")) && existsSync(join(VENDOR, "NOTICE"))).toBe(true);
  for (const skill of readdirSync(join(VENDOR, "skills"))) expect(existsSync(join(VENDOR, "skills", skill, "SKILL.md"))).toBe(true);
});
