# Design

## Context

See proposal.md for why. What shapes the approach:

- `templates/three/src/main.ts` keeps a `held` set of key codes from `keydown` and `keyup`. Phaser games use Phaser's keyboard plugin.
- The playtest (`packages/playtest/src/playtest.ts`) reads `window.__studio.keys`, presses each key through the Chrome DevTools Protocol, and passes when some part of `window.__studio.state()` changes that does not also change by itself.
- `packages/playtest/src/chrome.ts` speaks the protocol directly. The protocol has `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled` and `Input.dispatchTouchEvent`.
- The preview is a sandboxed frame with `allow-scripts allow-pointer-lock` and a strict Content-Security-Policy that allows inline styles.
- `packages/itch-page/src/form.ts` already fills the embed size fields on itch.io's edit form.
- The pinned skill `input-systems` teaches actions over raw input, and its reference `buffering-and-accessibility.md` covers building touch controls. The studio's layer must agree with it.
- nipplejs 1.0.4, from its readme: `nipplejs.create({ zone, mode, position, ... })` returns a manager that emits move and end events with a vector; modes are `dynamic`, `semi` and `static`.

## Goals / Non-Goals

**Goals:**

- A new game is playable start to finish on a phone, and the playtest proves it.
- The agent writes input once, against one small interface, for keys and touch together.
- A desktop player sees no difference.

**Non-Goals:**

- Gamepad support and key rebinding. The controls layer is the right place for both later.
- Touch gestures beyond stick, look-drag and buttons (pinch, swipe-to-cast).
- Redesigning a game's screen layout for upright phones.

## Decisions

1. **One studio-owned file, `src/controls.ts`, with a small interface.** A game calls `defineControls({ move: "stick", look: false, buttons: { jump: { keys: ["Space"], label: "Jump" }, ... } })` once, then reads `controls.move()` (x and y from -1 to 1), `controls.look()` (drag since last frame), `controls.held("jump")` and `controls.pressed("jump")` (true for one frame). Keys and touch feed the same answers. Alternative: on-screen buttons that fake keyboard events. Rejected: a stick has no key equivalent, fake events fight Phaser's own keyboard handling, and the skill teaches actions.

2. **The agent may edit `controls.ts`, but the template version covers the common cases.** It is game code, not a protected file, so an unusual game can extend it. The instructions say to declare controls there and to never add a second input path.

3. **nipplejs for the stick, plain elements for buttons.** The stick lives in the left half of the screen in `dynamic` mode, so it appears where the thumb lands. Buttons are fixed at the lower right, at least 48 CSS pixels across, with the label the game gave. A look area, when asked for, is the right half above the buttons. Alternative: write the stick by hand, about 80 lines. Kept as the fallback if task 1.1 finds nipplejs misbehaves in the sandboxed frame.

4. **Show touch controls by what the device is, then by what the player does.** Shown at start when `matchMedia("(pointer: coarse)")` matches. Hidden for good after the first real key press, shown after the first touch on a device that reported a fine pointer. This covers tablets with keyboards and laptops with touch screens.

5. **Every control is marked for the playtest.** The stick zone and each button carry `data-studio-control` with the control's name. `window.__studio.controls()` returns the declared controls. The touch pass needs no knowledge of the game.

6. **The touch pass.** After the key pass succeeds, the playtest reloads the game at 844 by 390 with touch on and a coarse pointer, waits for play as before, then:
   - checks every declared control is on the screen and no two overlap;
   - if the game is waiting to start, taps the middle of the screen, then the first button, and expects the phase to change;
   - drags the stick right for 400 ms and taps each button, expecting the same kind of state change the key pass looks for;
   - takes a screenshot named `3-touch`.
   Problems are worded for the agent, for example: "On a phone, tapping Jump changed nothing in the game's state." A game that declares no controls fails the pass with a message that says to declare them, unless it is marked keyboard-only (decision 8).

7. **Wide by default, with a turn note.** Games are laid out for a wide screen. In an upright window narrower than it is tall and under 600 CSS pixels wide, `controls.ts` shows "Turn your phone sideways" over the game and pauses input. A game that is meant to be upright sets `upright: true` in `defineControls`, and the touch pass then runs at 390 by 844.

8. **Old games and keyboard-only games.** A game without `controls.ts` is treated as keyboard-only: the touch pass is skipped and the report says so. A new game can say `touch: false` with a reason (a typing game), which also skips the pass. Either way the itch.io phone setting stays off.

9. **The itch.io setting follows the test.** When the latest release passed its touch pass, the store page step turns on itch.io's mobile setting for the embed; otherwise it leaves the setting as the user has it. The field's name is read from the live form in task 4.1, the same way the size fields were found.

## Risks / Trade-offs

- [Emulated touch in desktop Chrome is not a real phone] → It catches the common failures: no touch path at all, a start screen that needs Enter, controls off the screen. docs/make-a-game.md says to try a release on a real phone before selling.
- [The on-screen controls cover part of the game] → Buttons are see-through until pressed, and the guide tells the agent to keep the lower corners clear of anything the player must read.
- [Frame rate on phones is lower than on the test computer] → Out of scope here. The touch pass reports the frame rate at phone size, without a new floor.
- [Existing games lose nothing but gain nothing] → Moving one over is a normal request: "make it work on phones".

## Open Questions

- Whether the touch pass should be required for a release of a new game, or only reported. Proposed: required, because a game that silently does not work on phones is the failure this change exists to stop.
