# Design

## Context

Reasons are in proposal.md. What the code does now:

- `AssetService` makes pictures for any project. The list (`assets/plan.json`), versions, model rules and records in `packages/core` don't depend on the kind of project. Only the last step does: `publish()` copies to `public/assets` for a web page.
- `apps/studio/src/server.ts` lets mods use only the actions in `MOD_ACTIONS`, so every asset action is refused.
- A change to a web game's picture is tested while the user waits. A mod's check takes one to three minutes.
- The client test already refuses a mod when the game's log names one of its files as missing or unreadable (`ignoredFiles`).

### What shrinking does to real pictures

Measured on 2027-01-01 with six pictures WanGP had made for web games (model `z_image`), shrunk to 32×32 and 16×16 in two ways: plain averaging, and averaging followed by hard edges and 12 colors.

| Picture | 32×32 | 16×16 |
|---|---|---|
| Fox, bush, hammer | Clear | Clear enough |
| Glowing orb | Clear | Readable |
| Bow | String broken into dots | Only the grip is left |
| Katana, lying flat | Thin, with bits of its shadow | Handle gone, 3 of 16 rows used |

Plain averaging looks blurred and half see-through. Hard edges with few colors look right, but thin parts disappear. So the picture that is asked for matters as much as the shrinking.

## Goals / Non-Goals

**Goals:** reuse the web games' asset path, with one new step and one new destination. The same result from either maker.

**Non-goals:** a pixel editor, teaching a model a pixel style, and matching Minecraft's exact colors. Proposal.md lists the kinds of art left out.

## Decisions

### 1. The studio makes the pixels, not the model
Picture models asked for "16×16 pixel art" draw a large picture that only looks like pixels, with squares that don't line up. The studio asks for a simple picture and shrinks it itself, in TypeScript, with fixed steps: cut out, crop to the subject, fit in a square, shrink by averaging, make each pixel solid or clear, reduce to at most 12 colors. WanGP and Higgsfield pictures go through the same code.

Alternatives:
- *A pixel art model or style add-on.* Another license to review, different for each maker, and it would still need the grid step.
- *The agent writes the pixels as text.* Free and needs no maker. But nobody has tested how good it looks. It can be added later as a third source of versions.

The PNG code in `packages/render-higgsfield/src/picture.ts` moves to `packages/core`, where the new `pixel.ts` sits beside it.

### 2. Ask for a picture that survives shrinking
Mod pictures get their own wording instead of "For the game": one bold, chunky subject that fills a square, thick shapes, few colors, flat light, no shadow, no background, no text. Long things such as tools and weapons go corner to corner, as in Minecraft. Blocks are asked for as a flat surface seen straight on, edge to edge.

### 3. A mod picture is a `texture` with a place
`PlannedAsset` and `Asset` get an optional `use: { kind: "item" | "block", name, size: 16 | 32 }`. The type stays `texture`, so model rules and records don't change. A new asset type was rejected because every list of types in the studio would need it. The plan is refused if `name` isn't a valid Minecraft name or if two pictures want the same place.

A version stores two files: the original, and the pixel version made from it. The record lists the pixel step and its settings. Changing the size adds a version with the same original and the same source and models.

### 4. Each kind of project has its own destination
`publish()` moves behind the project kind. Web stays as it is. For mods it writes `src/main/resources/assets/<mod>/textures/<item|block>/<name>.png`. Those files belong to the studio: they join the watched files in `checkpoints.ts`, so an agent's edit to one is undone. Pictures at other paths, from older mods, are left alone.

The agent writes the model files and names the picture `<mod>:item/<name>`. It can do this at once, because the stand-in is already there.

### 5. Stand-ins are drawn by the studio
A stand-in is a two-color checkered square with a border, in a color chosen from the picture's name, so two of them can be told apart in a screenshot. Copying a Minecraft picture was rejected: Mojang's files must not be in a mod. Version 0 already means "stand-in" in the records, and the release check uses that.

### 6. Pictures are tested in one queue, followed by state
Arriving pictures, size changes, earlier versions and the user's own pictures all go through one function for mods: apply, check, then keep with a checkpoint or put back. It runs like a mod's `restore` does now, so the page shows its state and nobody waits on an open request. Pictures that are waiting are applied together, because one run costs the same for one picture or ten. If that run fails, all go back, and each can be tried separately. Trying them one by one automatically was rejected, since ten pictures could take half an hour.

It doesn't start while the agent is working on the mod. It waits for that request to end.

### 7. Readable or not: a simple measure
Two numbers, both compared with the original at the same crop: how much of the subject's area is still solid after shrinking, and how much of the square it covers. Below the limits, the picture is kept but not put in use, and the user decides. The limits are set from the six measured pictures plus new ones (tasks 1.3 and 5.2): bow and katana must fail at 16×16, and fox, bush, hammer and orb must pass. This catches lost shapes, not ugly ones. The preview is for that.

### 8. Block seams are warned about, not repaired
The check compares opposite edges. Blending the edges automatically was rejected for now: at 16 pixels it smears a quarter of the picture. Many good blocks, such as ones with a frame, have edges on purpose, so this is a warning.

### 9. Disclosure follows the records
`disclosures()` now counts PNG files. It will read the records of the versions in use. Pictures without a record, from older mods, are still counted as AI-made, which is the careful answer.

### What a real mod showed (2027-01-01)
The packaged studio on the Spark (Linux arm64) had Claude Code make a mod with a gem, a hammer and a lamp block, and then add a sword, a key and a wand. The agent planned exactly those six pictures. Both versions passed in the real game with stand-ins first.

GPT Image 2.6 on the user's Higgsfield plan made six pictures for 4.5 credits, half of the budget. It delivered PNG files of 1024×1024. None failed the readable check, and none was made twice. Measured at 16×16:

| Picture | Area kept | Square filled |
|---|---|---|
| Gem | 0.986 | 0.879 |
| Hammer | 0.921 | 0.355 |
| Key | 0.926 | 0.352 |
| Sword | 0.916 | 0.266 |
| Wand | 0.875 | 0.195 |
| Lamp (block) | 1.000 | 1.000, no seam |

By eye all six can be told apart in the inventory, so the limits stay at 0.75 kept and 0.12 filled. The thinnest, the wand, is well above both, while the bow and the katana, made without this wording, are below. No picture made with this wording has failed yet, so the limits are still untested on a failure of that kind.

Testing new pictures in the real game took 40 to 50 seconds, for one picture or for two. The sword also passed at 32×32, from the same original and without credits.

The user played the mod on their Mac and reported that all six look right in the hand, in the inventory and in the world.

## Risks / Trade-offs

- [Thin subjects stay hard, even with better wording] → The check catches them, and 32×32 or a new picture is one click away.
- [32×32 beside Minecraft's 16×16 looks out of place] → 16×16 is the start, and the choice says so.
- [A bad request wastes Higgsfield credits] → The studio shows the price first and never makes a second try by itself. On 2027-01-01 Higgsfield quoted 0.75 credits (about $0.04) for one GPT Image 2.6 picture and 0.5 for Nano Banana 3.
- [WanGP and a game test at the same time heat up the Spark] → WanGP's own heat guard stopped it at 91 °C on 2027-01-01. Mod tests keep their limits, and a picture's test starts only after the picture is finished. If other pictures are still being made, both do run together, and task 5.3 measures that.
- [The agent forgets to plan pictures, or plans too many] → The instructions say to plan only what Minecraft doesn't have. Task 5.2 tries it with the real agent.
- [Both changes touch the same files] → `add-minecraft-mods` lands first.

## Migration Plan

Nothing to convert. A mod without `assets/manifest.json` has an empty Assets tab. To roll back, remove the change: pictures already in a mod are ordinary files and keep working.
