# Proposal

## Why

Games made in the studio can't be played on a phone or a tablet. The templates listen for `keydown` and `keyup` only, and the playtest presses keys only, so nothing ever checks touch. The one nod to touch is `touch-action: none` on the canvas. The studio publishes to itch.io. Someone who opens the game's page on a phone taps the game and nothing responds.

The pinned `input-systems` skill already says the right thing: touch should route through the same actions as keys. Nothing in the template gives the agent a way to do that, and nothing tests it.

[nipplejs](https://github.com/yoannmoinet/nipplejs) (MIT, version 1.0.4 on npm) is a small, well-used on-screen joystick with no dependencies.

## What Changes

- Both templates get a studio-written **`src/controls.ts`**. A game declares its controls once: a stick or four directions, a drag-to-look area for first-person games, and named buttons, each tied to the keys the game already uses. Game code asks `controls` what is held and never reads raw key events.
- On a device with a touch screen and no keyboard, the game shows an **on-screen stick and buttons**. With a keyboard, nothing is drawn and play is as today.
- Anything a key can do, a touch can do: **start, restart, pause and menus** included.
- The playtest gets a **touch pass**: it opens the game at phone size with touch turned on, drags the stick, taps every button, and reports controls that do nothing, sit off the screen or overlap.
- The store page step marks the game as **playable on phones** on itch.io when the touch pass is green.
- A phone held upright shows a short "turn your phone" note for games laid out wide.
- Games made before this change keep working with keys. They get touch when the user asks for it, and the agent's instructions say how to move a game over.
- Not included: gamepads, rebinding keys, and a phone-sized preview inside the studio.

## Capabilities

### New Capabilities

- `touch-controls`: playing a game by touch through one shared controls layer, the on-screen controls, and the playtest that proves they work.

### Modified Capabilities

None. `openspec/specs/` is empty. The unarchived `game-building` requirement that a build must pass its playtest keeps holding; this change adds a second pass to that playtest.

## Impact

- `templates/common/src/controls.ts` (new), both `main.ts` files, both `package.json` files (`nipplejs` 1.0.4, or a shelf entry if `add-library-shelf` lands first), `templates/common/index.html`, `templates/common/CLAUDE.md`.
- `packages/playtest`: touch and screen-size emulation in `chrome.ts`, the touch pass in `playtest.ts`, two new report fields.
- `packages/itch-page`: the phone setting on the itch.io edit form.
- `packages/agent-runner`: the repair loop passes touch problems to the agent like any other playtest problem.
- No change to the preview's isolation rules. nipplejs draws with inline styles, which the preview already allows.
