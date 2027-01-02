import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readJson } from "./files.ts";
import { standIn } from "./pixel.ts";
import type { Manifest, PixelSize, TextureKind, TextureUse } from "./types.ts";

/** File names Minecraft accepts. Dashes and dots are allowed too, but agents mix them up. */
const NAME = /^[a-z][a-z0-9_]{0,59}$/;
const KINDS: TextureKind[] = ["item", "block"];
const SIZES: PixelSize[] = [16, 32];

/** Why a picture's place in a mod can't be used, or nothing when it can. */
export function useProblem(use: Partial<TextureUse> | undefined): string {
  if (!use || !KINDS.includes(use.kind!)) return 'needs "use" with the kind "item" or "block"';
  if (typeof use.name !== "string" || !NAME.test(use.name))
    return `can't use the name ${JSON.stringify(use.name)}: take lowercase letters, numbers and underscores, starting with a letter`;
  return SIZES.includes(use.size!) ? "" : "can only be 16 or 32 pixels";
}

/** The mod's id in the game, or null for a web game. */
export function modOf(root: string): string | null {
  const path = join(root, "studio.json");
  const info = existsSync(path) ? (readJson(path) as { kind?: string; minecraft?: { id?: string } }) : {};
  return info.kind === "minecraft" ? (info.minecraft?.id ?? null) : null;
}

const resources = (mod: string) => `src/main/resources/assets/${mod}`;
/** Where the game looks for a picture, inside the project. */
export const texturePath = (mod: string, { kind, name }: Pick<TextureUse, "kind" | "name">) =>
  `${resources(mod)}/textures/${kind}/${name}.png`;

const placesIn = (mod: string, manifest: Manifest) => manifest.assets.flatMap(({ use }) => (use ? [texturePath(mod, use)] : []));

/** The pictures in a mod that belong to the studio, by the list on disk. None while that list can't be read. */
export function texturePlaces(root: string): string[] {
  try {
    const mod = modOf(root);
    const path = join(root, "assets", "manifest.json");
    return mod && existsSync(path) ? placesIn(mod, readJson(path) as Manifest) : [];
  } catch {
    return [];
  }
}

/** Put every listed picture, or its stand-in, where the game looks for it, and take away those no longer listed. */
export function publishTextures(root: string, mod: string, before: string[], manifest: Manifest) {
  const now = new Set(placesIn(mod, manifest));
  for (const place of before) if (!now.has(place)) rmSync(join(root, place), { force: true });
  for (const { use, versions, current } of manifest.assets) {
    if (!use) continue;
    const pixel = versions.find((one) => one.n === current)?.pixel;
    put(join(root, texturePath(mod, use)), pixel ? readFileSync(join(root, pixel.file)) : standIn(use.name, use.size));
  }
}

function put(path: string, data: Uint8Array) {
  if (existsSync(path) && readFileSync(path).equals(data)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

const isStandIn = (path: string, name: string) => {
  const data = readFileSync(path);
  return SIZES.some((size) => data.equals(standIn(name, size)));
};

/** Whether a place holds a picture the studio did not put there, such as one from an older mod. */
export function isTaken(root: string, mod: string, use: TextureUse): boolean {
  const place = texturePath(mod, use);
  return existsSync(join(root, place)) && !texturePlaces(root).includes(place) && !isStandIn(join(root, place), use.name);
}

/** Show stand-ins for pictures the agent just planned, so its own test can run. The studio's list isn't touched. */
export function tryStandIns(root: string, mod: string, uses: TextureUse[]) {
  for (const use of uses) {
    const path = join(root, texturePath(mod, use));
    if (!existsSync(path)) put(path, standIn(use.name, use.size));
  }
}

/** Takes away stand-ins for names an agent planned, tested and then dropped. */
export function dropLooseStandIns(root: string, mod: string) {
  const places = new Set(texturePlaces(root));
  for (const kind of KINDS) {
    const folder = join(root, resources(mod), "textures", kind);
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder)) {
      const name = file.slice(0, -4);
      if (!file.endsWith(".png") || places.has(texturePath(mod, { kind, name }))) continue;
      if (isStandIn(join(folder, file), name)) rmSync(join(folder, file));
    }
  }
}

/** The first file of a mod that still names a picture, or null. */
export function textureUser(root: string, mod: string, { kind, name }: TextureUse): string | null {
  const wanted = `${mod}:${kind}/${name}`;
  const folder = join(root, "src");
  if (!existsSync(folder)) return null;
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(json|java)$/.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    const text = readFileSync(path, "utf8");
    const code = entry.name.endsWith(".java");
    if (code ? new RegExp(`textures/${kind}/${name}(\\.png|")`).test(text) : text.includes(wanted) && namesTexture(text, wanted))
      return entry.name;
  }
  return null;
}

/** Only what stands under "textures" is a picture. An item also names its model, which can have the same name. */
function namesTexture(json: string, wanted: string): boolean {
  const holds = (value: unknown, inside: boolean): boolean => {
    if (typeof value === "string") return inside && value === wanted;
    if (!value || typeof value !== "object") return false;
    return Object.entries(value).some(([key, one]) => holds(one, inside || key === "textures"));
  };
  try {
    return holds(JSON.parse(json), false);
  } catch {
    // The game can't read it either, so the careful answer is that it does.
    return true;
  }
}
