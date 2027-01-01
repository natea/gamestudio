# Proposal

## Why

A hand-run trial on the Spark showed that the studio's coding agent can write, test and repair a real Minecraft mod (Fox Whistle, Minecraft 26.4.1). Game Studio itself can't: it only makes web games, its agents get no Minecraft guides, and nothing explains how to use them or how to get a mod to players.

## What Changes

- **Minecraft mods become a kind of project**, next to 2D and 3D web games. The studio builds the mod, tests it in the real game, and offers the finished file for download. The skills and releases need this first, because today there is no mod in the studio to use them on.
- **All 13 skills** from [minecraft-agent-skills](https://github.com/Jahrome907/minecraft-agent-skills) come with the studio, pinned to one commit. Every mod gets them. Web games don't.
- **Our own `minecraft-fabric-26-4` skill** comes along and wins where the 13 are out of date. In the trial it was the only one the agent opened.
- **A built-in Minecraft guide** in the studio: making a first mod, playing it on your own computer, every skill with an example to try, and releasing.
- **Release to CurseForge and Modrinth** from the Release tab, with the same rule as itch.io: nothing is sent until the user confirms where it goes and which version.
- **No GitHub repository is needed.** Both sites accept a file sent directly with a personal token. GitHub is only how `minecraft-ci-release` automates this for teams. The studio follows that skill's version and changelog rules, and sends the file itself.

### A limit to know about first

**Modrinth does not allow public listings for mods that AI wrote.** Its [rules](https://modrinth.com/legal/rules) changed on 2026-08-13, and its [explanation](https://support.modrinth.com/en/articles/16551575) says that ideas, design, prompting and testing don't count as human-made content. Mods made by the studio's agent fall under this. Most can still be *unlisted*: anyone with the link can download them, but search doesn't show them.

So the studio uploads to Modrinth only when the page isn't public, and says why. CurseForge is the public route. The only AI rule in its [moderation policies](https://support.curseforge.com/support/solutions/articles/9000197279-moderation-policies) is about misleading showcase pictures.

## Capabilities

### New Capabilities
- `minecraft-projects`: making, testing and downloading a Minecraft mod in the studio.
- `minecraft-skills`: which Minecraft guides come with the studio, which projects get them, and which one wins.
- `minecraft-tutorial`: the built-in guide to making, playing and releasing a mod.
- `mod-release`: preparing a mod release and sending it to CurseForge and Modrinth once the user confirms.

### Modified Capabilities
None. `openspec/specs/` is still empty because no earlier change is archived. The release rules in `bootstrap-game-studio` (checks first, confirm first, never change visibility or price) also hold for mods.

## Impact

- `packages/core`: a project kind that isn't a web page.
- New `packages/minecraft`: tool setup, build and tests in the game, mod release files, the guide's text, and uploads to the two sites. Nothing in it is used by web games.
- `packages/agent-runner`: instructions and permissions by project kind. Web games keep their current path.
- `apps/studio`: a Minecraft choice on the home page, a mod's Play and Release tabs, the guide, and two tokens in Settings.
- New: `templates/fabric`, `vendor/minecraft-skills`, `skills/minecraft-fabric-26-4`, and a Minecraft entry in `scripts/vendor-skills.ts`.
- Overlap: `add-model-as-code` also plans a top-level `skills/` folder for the studio's own skills. Whichever lands first creates it.
- Downloads on the studio's computer, once, after the user agrees: Java 25, Gradle, Minecraft and Fabric. The trial folder takes 1.6 GB.
- First version: Linux only, because that is where it was proven (the Spark). Other computers say so and keep making web games.
- License: the 13 skills are MIT and travel with their license. Minecraft's own code is never shipped with the studio.
- Mods are free. Minecraft's license says they may not be sold (design.md, decision 11).
