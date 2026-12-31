# Tasks

## 1. Try it by hand

- [ ] 1.1 In a scratch game from each template, add nipplejs 1.0.4 and one button, and play it in the studio's isolated preview with Chrome's phone emulation and on one real phone, through the studio's shared address if one is set up. Verify: the stick and button work in the sandboxed frame; any problem and the choice between nipplejs and a hand-written stick are written into design.md.
- [ ] 1.2 Drive the same game from `packages/playtest/src/chrome.ts` with `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled` and `Input.dispatchTouchEvent`. Verify: a scripted drag moves the player.

## 2. The controls layer

- [ ] 2.1 Write `templates/common/src/controls.ts`: `defineControls`, `move`, `look`, `held`, `pressed`, key handling, the stick, buttons, the look area, show and hide rules, the turn note, `data-studio-control` marks and `window.__studio.controls()`. Verify: browser tests for keys, touch, switching between them and the upright note.
- [ ] 2.2 Move both templates' `main.ts` to the controls layer, with start by tap. Add the dependency. Verify: both templates pass the existing key playtest unchanged.

## 3. The touch pass

- [ ] 3.1 `chrome.ts`: screen size, touch on, tap and drag helpers. Verify: unit tests against a small test page.
- [ ] 3.2 `playtest.ts`: the touch pass from design decision 6, the skip rule from decision 8, and `touch` and `touchScreenshot` in the report. Verify: tests with four fixture games: all working, a dead button, a start screen that needs Enter, and a button off the screen.
- [ ] 3.3 Repair loop: touch problems reach the agent with the words "on a phone". Verify: a test with a fake agent that fixes a dead button on the second try.

## 4. Store page

- [ ] 4.1 Find itch.io's mobile setting on the live edit form and add it to `packages/itch-page/src/form.ts`, set only when the latest release passed the touch pass. Verify: tests against `packages/itch-page/test/fake-itch.ts` for pass, fail and skipped. Reading the live form needs the user signed in to itch.io.

## 5. Guidance

- [ ] 5.1 Update `templates/common/CLAUDE.md`: declare controls in `controls.ts`, no second input path, keep the lower corners clear, how to move an older game over, and how to mark a keyboard-only game. Verify: the text agrees with the pinned `input-systems` skill.
- [ ] 5.2 With one real agent, make a platform game and a first-person game. Verify: both pass the touch pass, and both are playable on a real phone. Needs the user's go-ahead, because it uses their agent account.

## 6. Whole-flow check

- [ ] 6.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. Export one game from 5.2. Verify: the release playtest ran the touch pass on the exported files.
- [ ] 6.2 Update `docs/make-a-game.md`: games work on phones, what the touch test checks, and to try a real phone before selling. Verify: the steps work as written.
