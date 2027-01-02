# Proposal

## Why

A web game in the studio can be played seconds after a change. A mod can't: the Play tab shows screenshots, and to play it the user downloads a file, puts it in Minecraft's mods folder and restarts Minecraft. That breaks the quick back and forth the studio is for, and it is worse for a second player, such as the user's child on another Mac.

## What Changes

Two parts that don't need each other. Each can land alone.

- **Play in the Play tab.** The studio's computer runs the real game with the mod, and the Play tab shows it live with mouse, keyboard and sound. After a change that passed its tests, the game restarts into the same world with the new version.
- **Mods that arrive by themselves.** The user chooses which mods go to which computer. Each chosen mod's newest tested version then appears in a Minecraft folder kept for the studio on that Mac. Minecraft still has to be restarted there to load it.
- **A measurement first.** The live game is tried by hand on the Spark before the studio part is built. If it feels too slow, that part stops and the second part still goes ahead.

### Not in this change

- Changing a mod's code in a running game without a restart.
- Several people in one live game, or a live game for anyone outside the user's private network.
- Playing by touch on a phone or tablet.
- Installing Minecraft or Fabric on the players' computers, or signing in to Minecraft for anybody.
- Live play on a studio that runs on a Mac or Windows. Mods are only made on Linux.

## Capabilities

### New Capabilities
- `live-mod-play`: running a mod in the real game on the studio's computer and playing it from the Play tab.
- `mod-sync`: bringing the newest tested version of chosen mods to other computers.

### Modified Capabilities
None. `openspec/specs/` is still empty because no earlier change is archived. This change builds on `add-minecraft-mods` (`minecraft-projects`): its tests, screenshots and download stay as they are.

## Impact

- `packages/minecraft`: starting, stopping and replacing a live game, its test world, and its limits.
- `apps/studio`: the Play tab of a mod, a connection for the live picture, a Settings section for other computers.
- `templates/play`: a small project that plays a mod's finished file, and the world it starts in.
- New program on the studio's computer: [Selkies](https://github.com/selkies-project/selkies) 2.3.2 (MPL-2.0, ARM and Intel builds, 48 MB as an archive), downloaded with the Minecraft tools after the user agrees.
- For the second part: [Syncthing](https://syncthing.net) on both computers. The Spark has it, turned off. The Macs need it installed by their owner.
- The graphics chip and its heat are shared with WanGP.
