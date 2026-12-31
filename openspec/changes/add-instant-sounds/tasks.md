# Tasks

## 1. Try ZzFX in the template

- [ ] 1.1 In a scratch game, build one sound with `ZZFX.buildSamples`, put it in an `AudioBuffer` on `sound.ts`'s own context and play it in the isolated preview, in Chrome and Safari. Verify: no console error from ZzFX's idle `AudioContext`; the gain that matches a -3 dB generated sound is written into design.md. If the idle context is a problem, switch to decision 4's fallback and note it.
- [ ] 1.2 Collect eight recipes from ZzFX's sound designer (jump, pick-up, hit, explosion, laser, click, power-up, lose) and listen to each. Verify: the lists and what each number does are in the guide draft.

## 2. Template

- [ ] 2.1 Add `zzfx` 1.4.0 to both templates. Add `synth?: number[]` to the `sfx` type in both `assets.ts` files. Verify: the templates build.
- [ ] 2.2 `sound.ts`: build a buffer for each `synth` at load, clamp samples, refuse over-long sounds with a warning, and let a loaded file for the same id win. Verify: a browser test in `packages/playtest` style that a code sound plays, mute silences it, and a file replaces it.
- [ ] 2.3 Add `sounds()` to the template's `window.__studio` hook, returning the code sounds by id. Verify: the playtest still passes on both templates.

## 3. Guidance

- [ ] 3.1 Write the code-sounds guide with the recipes, install it with `installGuidance`, and add two lines to `templates/common/CLAUDE.md`. Verify: the guide is present for every agent.
- [ ] 3.2 With one real agent, ask for a small platform game. Verify: every sound effect in `used-assets.ts` has a code sound and is heard in the preview. Needs the user's go-ahead, because it uses their agent account.

## 4. Studio

- [ ] 4.1 `packages/core`: a "keep the code sound" flag on an asset, skipped by automatic making, "make all" and the paid approval count. Verify: unit tests for each of the three.
- [ ] 4.2 Assets tab: "Made in code" row with Play, Keep and "Make a recorded version". Verify: a browser test that keeps one of two sounds and sees one sound in the approval.
- [ ] 4.3 Credits list ZzFX when a code sound is in use; the disclosure is unchanged. Verify: release tests for a game with only code sounds and a game with none.

## 5. Whole-flow check

- [ ] 5.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. Make a game with no render host connected and export it. Verify: it has sound, passes the release playtest, and its credits name ZzFX.
- [ ] 5.2 Update `docs/make-a-game.md`: games have sound from the first version, and how to keep or replace a code sound. Verify: the steps work as written.
