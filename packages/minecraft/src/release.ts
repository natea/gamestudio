import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadManifest, openProject, readJson, StudioError, saveProject, texturePath, writeJson } from "@studio/core";
import type { ModFile, ModTest } from "./checks.ts";
import { LICENSES } from "./guide.ts";

const licenseText = (id: string, holder: string, year: number) =>
  id === "MIT"
    ? `MIT License

Copyright (c) ${year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`
    : `Copyright (c) ${year} ${holder}. All rights reserved.

You may download this mod and play with it. You may not copy, change or
distribute it or its code without written permission.
`;

const modJson = (root: string) => join(root, "src/main/resources/fabric.mod.json");

/** Writes the license the user chose into the mod, with the name they want on it. */
export function setLicense(root: string, id: string, holder: string) {
  const license = LICENSES.find((one) => one.id === id);
  const name = holder.replace(/\s+/g, " ").trim();
  if (!license) throw new StudioError("Choose one of the licenses in the list.");
  if (!name || name.length > 80) throw new StudioError("Say whose name goes on the license. A nickname is fine.");
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new StudioError("This project is not a Minecraft mod.");
  const mod = readJson(modJson(root)) as Record<string, unknown>;
  writeJson(modJson(root), { ...mod, authors: [name], license: license.id === "ARR" ? "All-Rights-Reserved" : license.id });
  writeFileSync(join(root, "LICENSE"), licenseText(license.id, name, new Date().getFullYear()));
  saveProject(root, { ...info, minecraft: { ...info.minecraft, license: license.id } });
}

/** What the changelog says about one version, or null. */
export function changelogFor(root: string, version: string): string | null {
  const path = join(root, "CHANGELOG.md");
  if (!existsSync(path)) return null;
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  const heading = (line: string) => line.match(/^##\s+\[?v?(\d+\.\d+\.\d+[\w.-]*)/)?.[1];
  const start = lines.findIndex((line) => heading(line) === version);
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (
    rest
      .slice(0, end < 0 ? undefined : end)
      .join("\n")
      .trim() || null
  );
}

const propertiesPath = (root: string) => join(root, "gradle.properties");
const VERSION_LINE = /^mod_version\s*=\s*(.*)$/m;

/** The version the mod has now, without the Minecraft version behind it. */
export const currentVersion = (root: string) =>
  existsSync(propertiesPath(root)) ? (readFileSync(propertiesPath(root), "utf8").match(VERSION_LINE)?.[1]?.trim() ?? "") : "";

export const isVersion = (text: string) => /^\d{1,4}\.\d{1,4}\.\d{1,4}(-(alpha|beta|rc)(\.\d{1,3})?)?$/.test(text);

/** What the next release is most likely called: the newest version in the changelog, or the mod's own. */
export function nextVersion(root: string): string {
  const path = join(root, "CHANGELOG.md");
  const newest = existsSync(path) ? readFileSync(path, "utf8").match(/^##\s+\[?v?(\d+\.\d+\.\d+[\w.-]*)/m)?.[1] : undefined;
  return newest && isVersion(newest) ? newest : currentVersion(root);
}

export interface ModRelease {
  /** `1.1.0+26.4.1` */
  full: string;
  version: string;
  minecraft: string;
  file: string;
  sha512: string;
  bytes: number;
  changelog: string;
  license: string;
  environment: string;
  /** Pictures and sounds of the mod's own that the studio has no record of, for the AI disclosure. */
  ownAssets: number;
  /** Pictures in use that the studio had made by AI. Missing in releases from before it could. */
  aiPictures?: number;
  made: string;
}

/** The pictures in use, by what the studio's records say about them, and every other picture or sound that comes with the mod. */
export function countAssets(root: string, mod: string): Pick<ModRelease, "ownAssets" | "aiPictures"> {
  const known = new Map<string, "generated" | "user">();
  for (const { use, versions, current } of loadManifest(root).assets) {
    const version = versions.find(({ n }) => n === current);
    if (use && version) known.set(texturePath(mod, use), version.provenance.source);
  }
  const folder = "src/main/resources/assets";
  const files = existsSync(join(root, folder))
    ? readdirSync(join(root, folder), { recursive: true }).map((name) => `${folder}/${String(name).replaceAll("\\", "/")}`)
    : [];
  return {
    ownAssets: files.filter((name) => /\.(png|ogg)$/i.test(name) && !known.has(name)).length,
    aiPictures: [...known.values()].filter((source) => source === "generated").length,
  };
}

/**
 * Makes a release folder with one tested mod file and its changelog. Refuses, changing nothing, when something is missing or a test
 * fails. The file that is tested is the file that is kept.
 */
export async function makeModRelease(
  root: string,
  target: string,
  version: string,
  test: (root: string) => Promise<ModTest>,
): Promise<ModRelease> {
  const info = openProject(root);
  if (info.kind !== "minecraft") throw new StudioError("This project is not a Minecraft mod.");
  if (!isVersion(version)) throw new StudioError("Use a version such as 1.1.0.");
  if (!info.minecraft.license || !existsSync(join(root, "LICENSE")))
    throw new StudioError("Choose a license first. Both stores ask for one.");
  const missing = loadManifest(root).assets.filter(({ use, current }) => use && !current);
  if (missing.length)
    throw new StudioError(
      `${missing.map(({ id }) => id).join(", ")} ${missing.length > 1 ? "still have stand-ins" : "still has a stand-in"} for a picture. Make ${missing.length > 1 ? "them" : "it"} or use your own on the Assets tab first.`,
    );
  const changelog = changelogFor(root, version);
  if (!changelog)
    throw new StudioError(
      `CHANGELOG.md says nothing about version ${version}. Ask in the chat: "Add version ${version} to the changelog, with what players will notice."`,
    );
  const properties = readFileSync(propertiesPath(root), "utf8");
  if (!VERSION_LINE.test(properties))
    throw new StudioError("gradle.properties has lost its mod_version line. Ask in the chat to put it back.");
  const full = `${version}+${info.minecraft.version}`;
  const work = join(dirname(target), `.export-${crypto.randomUUID()}`);
  let done = false;
  try {
    writeFileSync(propertiesPath(root), properties.replace(VERSION_LINE, `mod_version=${version}`));
    const tested = await test(root);
    if (!tested.ok || !tested.file) throw new StudioError(`The release failed its test: ${tested.problems.join("\n")}`);
    const { file } = tested;
    checkFile(file, full);
    mkdirSync(work, { recursive: true });
    cpSync(file.path, join(work, file.name));
    writeFileSync(join(work, "CHANGELOG.md"), `# ${info.name} ${full}\n\n${changelog}\n`);
    rmSync(target, { recursive: true, force: true });
    renameSync(work, target);
    done = true;
    return {
      full,
      version,
      minecraft: info.minecraft.version,
      file: file.name,
      sha512: file.sha512,
      bytes: file.bytes,
      changelog,
      license: file.license,
      environment: file.environment,
      ...countAssets(root, info.minecraft.id),
      made: new Date().toISOString(),
    };
  } finally {
    if (!done) writeFileSync(propertiesPath(root), properties);
    rmSync(work, { recursive: true, force: true });
  }
}

function checkFile(file: ModFile, full: string) {
  if (file.version !== full)
    throw new StudioError(
      `The mod file says version ${file.version || "nothing"} instead of ${full}. Ask in the chat to fix the version in build.gradle.`,
    );
  if (!file.license) throw new StudioError("The mod file names no license. Choose the license again.");
}

/** Which AI disclosures to tick on Modrinth. The studio knows its agent wrote the code and the words in the mod. */
export function disclosures({ ownAssets, aiPictures = 0 }: Pick<ModRelease, "ownAssets" | "aiPictures">): { name: string; why: string }[] {
  return [
    { name: "AI-generated code", why: "The coding agent wrote it." },
    { name: "AI-generated text", why: "The coding agent wrote the names and descriptions in the mod." },
    ...(aiPictures || ownAssets
      ? [
          {
            name: "AI-generated assets",
            why: aiPictures
              ? `AI made ${aiPictures} of the mod's item and block pictures.`
              : `The mod has ${ownAssets} pictures or sounds of its own. Leave this out if you made them all yourself.`,
          },
        ]
      : []),
  ];
}
