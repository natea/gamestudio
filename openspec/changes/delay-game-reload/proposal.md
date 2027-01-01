# Proposal

## Why

The studio reloads the game on the Play tab every time a new version is ready. Assets arrive one batch at a time, often minutes after they were asked for, so a player in the middle of a game loses their progress again and again with no way to stop it.

## What Changes

- A "Load new versions automatically" checkbox under the game. It is on by default, which keeps today's behavior, and the choice is remembered in the browser.
- With it off, the game that is being played keeps running when a new version is ready. The Play tab says a new version is ready and offers "Load it now".
- "Restart" always starts the newest version.
- The choice covers every new version: finished assets, changes from the chat, and going back in History.

## Capabilities

### New Capabilities
- `game-reloading`: when the game on the Play tab moves to a new version, and how the player decides that.

### Modified Capabilities
None. The related requirements (game building) are still in the unarchived `bootstrap-game-studio` change, so `openspec/specs/` has nothing to modify yet.

## Impact

- `apps/studio/src/ui/app.tsx`: the Play tab keeps the version being played apart from the newest one.
- `apps/studio/src/ui/app.css`: the notice and the row under the game.
- `apps/studio/test/reload.test.ts`: a new browser test.
- `docs/make-a-game.md`: the new choice.
- No server, API or game template changes, and no new dependencies.
