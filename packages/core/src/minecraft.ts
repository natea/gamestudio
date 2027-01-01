import { StudioError } from "./types.ts";

/** The one set of versions mods are made for. They are tested together, and change together. */
export const MINECRAFT = {
  version: "26.4.1",
  java: 25,
  loader: "0.20.1",
  loom: "1.20.2",
  fabricApi: "0.170.1+26.4.1",
};

/** Whether a description asks for a Minecraft mod. A game that is only like Minecraft stays a web game. */
export const wantsMod = (description: string) =>
  /\bminecraft\b[^.!?]{0,60}\b(mod|mods|plugin|plugins)\b|\b(mod|mods|plugin|plugins)\b[^.!?]{0,40}\bminecraft\b|\b(fabric|neoforge) mod\b/i.test(
    description,
  );

const CANT: [RegExp, string][] = [
  [
    /\b(server|paper|spigot|bukkit|purpur|folia|velocity) plugins?\b|\bminecraft plugins?\b|\bplugins? for (paper|spigot|bukkit|purpur|a server|my server|minecraft)\b/i,
    "Server plugins",
  ],
  [/\bneoforge\b|\b(for|on|with|using) forge\b|\b(minecraft )?forge (mod|mods|loader)\b/i, "Mods for Forge or NeoForge"],
  [/\bquilt loader\b|\b(for|on|using) quilt\b/i, "Mods for Quilt"],
  [/\bbedrock edition\b|\bminecraft bedrock\b|\bbedrock add-?ons?\b/i, "Add-ons for Bedrock Edition"],
];

/** Refuses a kind of mod that can't be built and tested here. */
export function refuseMod(description: string) {
  const found = CANT.find(([pattern]) => pattern.test(description));
  if (found)
    throw new StudioError(
      `${found[1]} can't be built and tested here yet. Game Studio makes Fabric mods for Minecraft Java Edition ${MINECRAFT.version}.`,
    );
}

/** What the mod is, without the words that ask for it: "Make a Minecraft mod that adds a fox whistle" is about a fox whistle. */
export function modName(description: string): string {
  const [first = ""] = description.trim().split(/[.;:!?\n]/);
  const rest = first
    .replace(/^.{0,60}?\bmods?\b[\s,]*(for minecraft)?[\s,]*((that|which|where|with|for|called|named)\b)?\s*/i, "")
    .replace(/^(it )?(adds?|has|gives( me| you| players)?|lets( me| you| players)?)\s+/i, "")
    .replace(/^(a|an|the|some|new)\s+/i, "")
    .replace(/\bminecraft('s)?\b\s*/gi, "")
    .trim();
  return rest || "My mod";
}

const RESERVED = new Set(
  "abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while minecraft java fabric fabricloader realms".split(
    " ",
  ),
);

/** The mod's id in the game: lowercase letters, numbers and underscores, starting with a letter. */
export function modId(id: string): string {
  const plain = id.replaceAll("-", "_").replace(/^(?=\d)/, "mod_");
  return (RESERVED.has(plain) || plain.length < 2 ? `${plain}_mod` : plain).slice(0, 60);
}

/** The Java package of the mod's code. An id is always a valid one. */
export const modPackage = (mod: string) => mod;
