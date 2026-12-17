import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { StudioError } from "./types.ts";

/** Write through a temporary file, so a crash never leaves half a record. */
export function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`, { flush: true });
  renameSync(`${path}.tmp`, path);
}

export function readJson(path: string): unknown {
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw new StudioError(`${path} is not valid JSON.`);
  }
}
