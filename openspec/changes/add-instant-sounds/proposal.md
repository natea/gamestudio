# Proposal

## Why

The first version of every game is silent. `templates/common/src/sound.ts` says so in its first line: "A sound that has not been generated yet is silent." Sound effects arrive only after WanGP makes them on a graphics card, or after ElevenLabs makes them for credits (`add-elevenlabs-sounds`). A user with neither never hears a jump or a hit, and a silent game feels unfinished however good it looks.

[ZzFX](https://github.com/KilledByAPixel/ZzFX) (MIT, version 1.4.0 on npm, 30 KB unpacked) builds a sound effect in the browser from a list of about 20 numbers. There is no file, no model, no graphics card and no key. The coding agent can write those numbers while it writes the game.

## What Changes

- Every sound effect a game uses can carry a **code sound**: the list of ZzFX numbers, written by the agent next to the asset's id in `src/used-assets.ts`.
- `sound.ts` plays the code sound whenever the asset has no generated file. When a generated file arrives, it takes over with no change to the game's code.
- The agent's instructions say to give every sound effect a code sound in the first version, with starter recipes for the common ones: jump, pick-up, hit, explosion, laser, click, power-up, lose.
- The Assets tab shows such a sound as "Made in code", with a play button, and lets the user **keep the code sound** so the studio does not make a file for it. This matters most when the maker is paid.
- The credits page names ZzFX with its licence when a game uses a code sound.
- Not included: music (ZzFXM, the matching music player, is a later idea), voices, and an editor for tuning the numbers by hand.

## Capabilities

### New Capabilities

- `code-sounds`: sound effects built from numbers in the game's own code, how they stand in for and give way to generated files, and how they appear in the Assets tab, the credits and the AI disclosure.

### Modified Capabilities

None. `openspec/specs/` is empty. The unarchived `asset-generation` requirements keep holding: a generated file still replaces a placeholder only after it passes its own test.

## Impact

- `templates/common/src/sound.ts` and both `assets.ts` files: the `sfx` entry type gains an optional `synth` list; `playSound` falls back to it.
- `templates/*/package.json`: `zzfx` 1.4.0. If `add-library-shelf` lands first, ZzFX is one more entry on its list and the credits come from there.
- `templates/common/CLAUDE.md` and one studio-written guide with the recipes.
- `packages/core`: the asset record gains "keep the code sound"; an asset marked so is skipped by automatic making and by the paid-maker approval count.
- `apps/studio`: the Assets tab row for a code sound.
- The AI disclosure does not change. A code sound is code, and the disclosure already says the code was written by an AI agent. It is not counted as an AI-generated sound file.
- Games made before this change stay as they are until a request touches their sounds.
