# Proposal

## Why

A mod made in the studio can only reuse Minecraft's own pictures, so a new item looks like an old one. The studio already makes pictures for web games with WanGP or Higgsfield, but mods are shut out of that, and nothing turns a large smooth picture into the small pixel art Minecraft expects.

## What Changes

- **New pictures for items and blocks.** The coding agent lists the pictures a mod needs. The user approves them on the mod's Assets tab, as for a web game, and the finished pictures go into the mod.
- **Either maker.** WanGP or Higgsfield, whichever the user has chosen for pictures. A Higgsfield picture still shows its price and waits for the user's approval.
- **Pixel art made by the studio.** The maker delivers a large picture. The studio cuts it out, shrinks it to 16×16 or 32×32, and gives it hard edges and few colors. None of the 13 Minecraft skills does this: `minecraft-imagegen` leaves that work to be done by hand.
- **The user's own pictures.** A user can supply a picture for an item or block and say under which license.
- **A preview that tells the truth.** The Assets tab shows the original next to the pixel version, enlarged without blur, and the size can be changed without making or paying for a new picture.
- **Tested in the game.** A new picture is accepted only if the mod still passes. Otherwise the old one returns.
- **Honest release.** The AI disclosure for the stores follows the record of each picture in use: made by AI, or supplied by the user.

### Not in this change

- Sounds, creature skins, armor as worn, animated pictures, and 3D models.
- AI pictures for a mod's icon or store page. Modrinth forbids them, and the `mod-release` rule stays.

## Capabilities

### New Capabilities
- `mod-textures`: planning, approving, testing, replacing and releasing the item and block pictures of a mod.
- `pixel-art`: turning a large picture into a small Minecraft picture, and refusing one that can't be read at that size.

### Modified Capabilities
None. `openspec/specs/` is still empty because no earlier change is archived. This change builds on these unarchived ones:
- `add-minecraft-mods` must land first. This change adds to its `minecraft-projects` and `mod-release` without changing a requirement there. Its design lists art for mods as a non-goal, and this is that follow-up.
- `bootstrap-game-studio` (`asset-generation`, `asset-licensing`) and `explore-higgsfield-assets` (`cloud-asset-maker`): their rules on approval, price, model terms and privacy apply to mods unchanged.

## Impact

- `packages/core`: where a kind of project keeps its finished pictures, the wording sent to the maker, and the watched files.
- `packages/minecraft`: the pixel art step, stand-in pictures, a check of the pictures, and the disclosure.
- `packages/render-higgsfield`: its picture reading and writing moves to a shared place. What it does stays the same.
- `apps/studio`: an Assets tab for mods, and the asset actions that the server now refuses for mods.
- `templates/fabric/CLAUDE.md`, the Minecraft guide and `docs/make-a-game.md`: they now say the agent can't get new art.
- No new dependency. Mods made before this change keep working and gain an empty Assets tab.
- Testing with real pictures needs one maker: WanGP running on the Spark, or Higgsfield credits the user agrees to spend. Everything else is tested with stored pictures.
