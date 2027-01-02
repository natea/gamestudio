/** The words and lists the studio's own page shows about Minecraft. Nothing here may import, because it also runs in the browser. */

export interface GuideLink {
  text: string;
  url: string;
}

export interface GuideStep {
  title: string;
  /** Short paragraphs. Each is one thing to know or do. */
  text: string[];
  /** Put in the message box when chosen. Only the first is about a new mod. */
  example?: string;
  picture?: "creative" | "whistle";
  links?: GuideLink[];
}

export interface SkillEntry {
  /** The name of the skill's folder. */
  skill: string;
  title: string;
  purpose: string;
  /** `builds`: the studio makes and tests it. `advice`: the agent can explain it, not test it. `elsewhere`: for servers, which the studio doesn't run. */
  use: "builds" | "advice" | "elsewhere";
  example: string;
  /** What to know before asking, or where the skill is useful instead. */
  note?: string;
  /** The example is about a mod that is already there. */
  later?: true;
}

/** `first` starts a mod. The rest are about one that is there. */
export const FIRST_MOD =
  "Make a Minecraft mod that adds a fox whistle. When I use it, every fox within 32 blocks runs to me and glows for ten seconds. I can craft it from a stick, string and sweet berries.";

export const STEPS: GuideStep[] = [
  {
    title: "Describe your mod",
    text: [
      "A mod adds something to Minecraft or changes how it works. Say what it is, what happens when the player uses it, and how they get it.",
      "Start small: one item, one creature's behavior or one new rule. You can add more later.",
      "The studio makes the mod, then tries it on a test server and in the real game before you see it. The first version takes about ten minutes.",
    ],
    example: FIRST_MOD,
  },
  {
    title: "Ask for a change",
    text: [
      "Look at the pictures on the Preview tab. They come from the real game. Then write what should be different, in your own words.",
      "If a change doesn't pass its tests, your last working version stays.",
    ],
    example: "Make the whistle work from twice as far away, and let it break after 50 uses.",
  },
  {
    title: "Play it in the studio",
    text: [
      "On the Play tab, choose Play. The real game starts on the studio's computer, and you play it in the browser. You need nothing else for this, not even Minecraft. The first time, the studio asks before it downloads what it needs.",
      "Click the picture to play. Now the mouse turns your view. Press Escape to pause and get the mouse back. To go on, click the picture again and choose Back to Game.",
      "You are in a flat Creative world that belongs to this mod. Press E, choose the compass tab at the top right, and type your item's name to find it. What you build stays there. Fresh world deletes it and starts again.",
      "You can ask for a change while you play. When it has passed its tests, the game restarts by itself with the new version, in the same world.",
      "The game saves and stops when nobody has played for ten minutes, or when the computer gets too hot.",
    ],
  },
  {
    title: "Give it its own look",
    text: [
      "A new item or block can look like something from Minecraft, or get a picture of its own. Say what it looks like when you ask for it. The picture is then listed on the Assets tab, and until it is made the mod shows a checkered stand-in.",
      "There you have the picture made by AI, or choose Use my own file for one you drew. The studio turns it into pixel art and tries it in the real game before the mod uses it.",
      "Start with 16×16 pixels, the size of Minecraft's own pictures. 32×32 shows more and looks finer than the rest of the game. Thick, simple shapes work best, because thin parts such as a bowstring disappear.",
      "Creatures, worn armor, moving pictures and sounds can't be made yet. The mod uses Minecraft's own for those.",
    ],
    example: "Add a ruby: a chunky red gem with a dark outline. Give it its own picture, and let me find it in chests.",
  },
  {
    title: "Install Fabric on your computer",
    text: [
      "You need Minecraft: Java Edition and its launcher. Fabric is a free program that lets Minecraft load mods.",
      "Do you play with the CurseForge app? Then skip this step and the next one, and follow the one after them.",
      "Start Minecraft once without mods, then close it. Download the Fabric installer, open it, choose the Minecraft version your mod's Play tab names, and choose Install.",
      "Fabric adds its own entry to the Minecraft launcher. Your normal Minecraft stays as it was.",
    ],
    links: [{ text: "Get the Fabric installer", url: "https://fabricmc.net/use/installer/" }],
  },
  {
    title: "Put the mod in the game",
    text: [
      "On the Play tab, choose Download the mod. Also download Fabric API, which most mods need, in the version the Play tab names.",
      "Put both .jar files in Minecraft's mods folder, and don't unpack them. On a Mac: in Finder choose Go, Go to Folder, and type ~/Library/Application Support/minecraft. On Windows: press the Windows key and R, and type %appdata%\\.minecraft. On Linux it is ~/.minecraft. Make a folder called mods there if there is none.",
      "When you get a newer version of your mod, delete the old file first. Two versions together stop the game from starting.",
      "A mod can do anything on your computer that you can, and a coding agent wrote this one. Only share a mod you have played yourself.",
    ],
    links: [{ text: "Get Fabric API", url: "https://modrinth.com/mod/fabric-api/versions" }],
  },
  {
    title: "Or use the CurseForge app",
    text: [
      "The CurseForge app keeps each set of mods in a profile of its own, and installs Fabric for you. You don't need the Fabric installer.",
      "In the app, open Minecraft and create a custom profile. Choose the Minecraft version your mod's Play tab names, and Fabric. Make a new profile even if you have others, because mods for another Minecraft version or for Forge don't work with yours.",
      "In the new profile, choose to add more content, search for Fabric API, and install the version the Play tab names. If the app doesn't list that version, download the file from the link below.",
      "On the Play tab, choose Download the mod. In the app, open the profile's menu, the one with three dots, and choose Open Folder. Put the .jar file in the folder called mods, and don't unpack it. If you downloaded Fabric API yourself, put it there too.",
      "When you get a newer version of your mod, delete the old file from that folder first. Then press Play on the profile.",
    ],
    links: [{ text: "Get Fabric API", url: "https://modrinth.com/mod/fabric-api/versions" }],
  },
  {
    title: "Try it in a Creative world",
    text: [
      "In the launcher, choose the Fabric entry next to the Play button, then Play. In the CurseForge app, press Play on your profile. Then choose Singleplayer, Create New World, set Game Mode to Creative, and create the world.",
      "Walk with W, A, S and D, look around with the mouse, and jump with Space. Press Space twice to fly.",
      "Press E to open the Creative inventory. Choose the compass tab at the top right and type your item's name. Click the item, click a slot in the bottom row, and press E to close.",
      "Turn the mouse wheel until the item is in your hand. The right mouse button uses it. On a Mac without one, hold Control and click.",
      "To place a creature, press E and search for its spawn egg, such as fox spawn egg. Put the egg in the bottom row, point at the ground and press the right mouse button.",
    ],
    picture: "creative",
  },
  {
    title: "Share it",
    text: [
      "On the Release tab, choose a license and a version, and the studio tests the finished file once more. You can send that file to friends yourself, or upload it to a store.",
      "You don't need a GitHub account or repository. The studio sends the file straight to the store after you confirm.",
      "CurseForge can list your mod publicly. People there check every file first. The studio asks CurseForge to hold the approved file until you release it yourself.",
      "Modrinth doesn't list mods publicly when AI wrote them, and the studio's agent writes the code. You can still use an unlisted page there: people with the link can download the mod, and search doesn't show it.",
      "You can't sell a mod. Minecraft's license says so. Don't start the mod's name with Minecraft, and say on its page that it isn't an official Minecraft product.",
      "Use pictures from the real game on the mod's page, such as the ones on the Preview tab. AI-made pictures aren't allowed on Modrinth, and CurseForge refuses misleading ones.",
    ],
    example: "Get the mod ready for version 1.1.0: add it to the changelog, with what players will notice.",
  },
];

export const SKILLS: SkillEntry[] = [
  {
    skill: "minecraft-modding",
    title: "Items, blocks and creatures",
    purpose: "How to add new things to the game and decide what they do.",
    use: "builds",
    example: "Add a lantern charm. While I hold it, monsters within 8 blocks glow so I can see them through walls.",
  },
  {
    skill: "minecraft-testing",
    title: "Tests in the game",
    purpose: "How the agent checks that the mod does what you asked, and nothing else.",
    use: "builds",
    example: "Add tests that the lantern charm does nothing in an empty hand, and never makes animals glow.",
    later: true,
  },
  {
    skill: "minecraft-datapack",
    title: "Recipes, loot and goals",
    purpose: "Recipes, what chests and creatures drop, advancements and groups of items.",
    use: "builds",
    example: "Let me craft 4 string from 1 cobweb, and let spiders sometimes drop a cobweb.",
  },
  {
    skill: "minecraft-resource-pack",
    title: "Looks, names and sounds",
    purpose: "How items and blocks look, what they are called and which sounds they play.",
    use: "builds",
    example: "Make the lantern charm look like a soul lantern in my hand, and give it a name and a short hint.",
    later: true,
    note: "The agent reuses the game's own pictures and sounds, or plans a new item or block picture for you to have made on the Assets tab.",
  },
  {
    skill: "minecraft-world-generation",
    title: "New things in the world",
    purpose: "Plants, ores, structures and places that appear when the world is made.",
    use: "builds",
    example: "Make small patches of glow lichen covered boulders appear in taiga forests, about one every few hundred blocks.",
    note: "It shows only in parts of a world you haven't visited yet, so make a new world to see it.",
  },
  {
    skill: "minecraft-commands-scripting",
    title: "Commands",
    purpose: "Things you type in the chat after a slash, and small scripts made of them.",
    use: "builds",
    example: "Add a command /cobwebs that tells me how many cobwebs I carry.",
  },
  {
    skill: "minecraft-ci-release",
    title: "Versions and changes",
    purpose: "How to number versions and write down what changed, so players know what they get.",
    use: "builds",
    example: "Get the mod ready for version 1.1.0: add it to the changelog, with what players will notice.",
    later: true,
    note: "It also explains releasing with GitHub. You don't need that: the Release tab sends the file itself.",
  },
  {
    skill: "minecraft-imagegen",
    title: "Ideas for pictures",
    purpose: "How to describe a picture, such as an icon or a texture, to someone or something that draws.",
    use: "advice",
    example: "Describe an icon for this mod that I could draw myself, 16 by 16 pixels, with its colors.",
    later: true,
    note: "Ideas only. Pictures for items and blocks are made on the Assets tab. Draw the icon yourself: Modrinth forbids AI-made pictures on a mod's page.",
  },
  {
    skill: "minecraft-multiloader",
    title: "Mods for Fabric and NeoForge together",
    purpose: "How one mod can work with two programs that load mods.",
    use: "advice",
    example: "What would have to change in this mod to also work with NeoForge? Only explain it, and change nothing.",
    later: true,
    note: "The studio builds and tests Fabric only, so it can't make the NeoForge version.",
  },
  {
    skill: "minecraft-plugin-dev",
    title: "Server plugins",
    purpose: "Add-ons for Paper servers, which players join without installing anything.",
    use: "advice",
    example: "Could this idea be a server plugin instead of a mod? Only explain it, and change nothing.",
    note: "The studio can't build or test plugins. Use this skill with Claude Code in a plugin's own folder.",
  },
  {
    skill: "minecraft-server-admin",
    title: "Running a server",
    purpose: "Setting up a Minecraft server, backing it up and finding out why it is slow.",
    use: "elsewhere",
    example: "My server gets slow when ten friends join. What should I check?",
    note: "The studio can't run or test servers. Use this skill with Claude Code on the computer that runs yours.",
  },
  {
    skill: "minecraft-worldedit-ops",
    title: "Big building jobs",
    purpose: "Changing thousands of blocks at once with the WorldEdit add-on, and undoing it.",
    use: "elsewhere",
    example: "How do I turn all the stone in this area into bricks?",
    note: "The studio can't run or test servers. Use this skill with Claude Code next to a server that has WorldEdit.",
  },
  {
    skill: "minecraft-essentials-ops",
    title: "Homes, warps and kits",
    purpose: "Settings of EssentialsX, an add-on that gives a server homes, warps, kits and money.",
    use: "elsewhere",
    example: "Give new players a starter kit once a day.",
    note: "The studio can't run or test servers. Use this skill with Claude Code on a Paper or Spigot server with EssentialsX.",
  },
];

export const USE: Record<SkillEntry["use"], string> = {
  builds: "The studio makes and tests this",
  advice: "Advice only: the studio can't test the result",
  elsewhere: "Not for the studio: it can't run or test servers",
};

/** When this project last read both stores' rules. */
export const RULES_CHECKED = "2027-01-01";

/** What each store allows, for the guide and the Release tab. */
export const STORE_RULES = [
  {
    store: "CurseForge",
    text: "Can list the mod publicly after its people approve it. Asks for a real description and a changelog, and refuses many small projects of little effort.",
    url: "https://support.curseforge.com/support/solutions/articles/9000197279-moderation-policies",
  },
  {
    store: "Modrinth",
    text: "No public page for a mod that AI wrote. In most cases it can be unlisted. Asks you to tick what was made with AI.",
    url: "https://modrinth.com/legal/rules",
  },
  {
    store: "Minecraft",
    text: "Mods you made are yours to share, and may not be sold. Share only the mod, never the game's own files.",
    url: "https://www.minecraft.net/en-us/eula",
  },
];

/** Licenses the studio can write out in full. The first is the usual one. */
export const LICENSES = [
  { id: "ARR", name: "All rights reserved", means: "People may play with the mod. Nobody may copy its code." },
  { id: "MIT", name: "MIT", means: "Anyone may use and change the code, if they keep your name in it." },
] as const;

export type StoreId = "modrinth" | "curseforge";
export const STORES: Record<StoreId, { name: string; tokens: string }> = {
  modrinth: { name: "Modrinth", tokens: "https://modrinth.com/settings/pats" },
  curseforge: { name: "CurseForge", tokens: "https://authors.curseforge.com/#/settings/api-tokens" },
};
export const isStore = (id: unknown): id is StoreId => id === "modrinth" || id === "curseforge";
export const curseforgeFiles = (id: string) => `https://authors.curseforge.com/#/projects/${id}/files`;
