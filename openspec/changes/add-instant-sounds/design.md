# Design

## Context

See proposal.md for why. What shapes the approach:

- `templates/common/src/sound.ts` owns one `AudioContext` and one main gain for muting. `playSound(id)` returns a stop function and does nothing when the id has no loaded buffer.
- `assets.ts` (both engines) loads a sound only when `assets/index.json` has a file for its id. `src/used-assets.ts` lists every id with its type: `{ type: "music" | "sfx" | "voice" }`.
- Generated sound effects are trimmed and peaked to -3 dB (`FINISH.sfx` in `packages/core/src/prompts.ts`).
- The playtest fails a game on any `console.error` or thrown error, not on warnings.
- ZzFX 1.4.0, read from its source on 2026-12-30: the module exports `zzfx(...numbers)` and a `ZZFX` object with `buildSamples(...numbers)` (returns the samples), `playSamples`, `sampleRate` 44100, a master `volume` of 0.3, and its own `audioContext`, made when the module loads.

## Goals / Non-Goals

**Goals:**

- A game has sound effects in its first playable version, on any computer.
- A generated file, when one is made, replaces the code sound without a new agent run.
- The user can decide a code sound is good enough and spend nothing on it.

**Non-Goals:**

- Music and voices in code.
- Matching the quality of a generated sound. Code sounds are retro bleeps, which suits many small games and is a clear placeholder in the rest.
- A sound designer screen in the studio.

## Decisions

1. **The numbers live in `used-assets.ts`, on the asset's own line.** `jump: { type: "sfx", synth: [...] }`. The agent already lists every id there, and the game already imports that file. Alternative: `assets/plan.json`. Rejected: the game does not read the plan at run time, and the plan describes what to generate, not what plays now.

2. **Build samples with ZzFX, play them through `sound.ts`.** On load, each `synth` list goes through `ZZFX.buildSamples` once and the result is stored as an `AudioBuffer` in the same map as loaded files. `playSound` then needs no second path: mute, volume, loop and stop all work as today. A file in `assets/index.json` for the same id wins. Alternative: call `zzfx()` at play time. Rejected: it plays through ZzFX's own context, so the mute button would not reach it.

3. **Scale code sounds to sit with generated ones.** ZzFX applies its 0.3 master volume in `playSamples`, which this design does not use. `sound.ts` applies one fixed gain to code sounds, set in task 1.1 so a code sound and a generated sound at -3 dB are about equally loud.

4. **A dependency, not a copy.** `zzfx` 1.4.0 at an exact version in both templates. ZzFX's own `AudioContext` is created on import and never used; it stays suspended. Alternative: copy the 100 lines of `buildSamples` into the template with the MIT notice. Kept as the fallback if task 1.1 finds the idle context causes an error or a visible warning in Chrome or Safari.

5. **Recipes come from ZzFX's own sound designer.** The guide holds one tested list of numbers per common sound and says which numbers to nudge (frequency, length, slide, noise). Each recipe is played and checked by ear before it goes in. The agent copies and adjusts; it does not invent 20 numbers from nothing.

6. **"Keep the code sound" is a flag on the asset.** Stored in the asset's record in `assets/manifest.json`, set from the Assets tab. A kept asset is left out of automatic making, of the "make all" action and of the paid-maker approval list. The user can clear the flag at any time, and the asset then behaves like any other planned sound.

7. **The Assets tab plays the code sound itself.** The studio's page reads the numbers from the game's built `used-assets` data through the playtest hook: `window.__studio.sounds?.()` returns `{ id: numbers }`. The studio asks the running preview for it and plays the samples in its own page with the same ZzFX version. Alternative: parse `used-assets.ts` in the studio. Rejected: it is TypeScript the agent edits freely.

8. **Credits.** A game with at least one code sound in use lists ZzFX and its MIT licence. With `add-library-shelf` in place this is the shelf's normal credits path. Without it, `credits()` gets this one extra section.

## Risks / Trade-offs

- [The agent writes numbers that sound bad or far too loud] → Recipes as the starting point, a fixed gain, and samples clamped to the -1 to 1 range before they become a buffer.
- [A bad list makes `buildSamples` return an endless or huge buffer] → Refuse a code sound longer than the same 10-second limit generated sound effects have, with a console warning and silence for that id.
- [Users take the bleeps for the final sound and never make real ones] → The Assets tab labels them "Made in code" and offers "Make a recorded version" beside "Keep".
- [A second `AudioContext` per page] → Decision 4's fallback.

## Open Questions

- Whether the first playtest should fail a game whose sound effects have neither a file nor a code sound. Leaning no: a warning in the agent's report is enough until the recipes have proved themselves.
