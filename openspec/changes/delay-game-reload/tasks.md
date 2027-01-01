# Tasks

## 1. Holding a version

- [x] 1.1 In `app.tsx`, keep the version being played apart from the newest one, and compare both build number and address
- [x] 1.2 Add the "Load new versions automatically" checkbox, on by default and remembered in the browser
- [x] 1.3 Show the notice with "Load it now" while a version waits, and make "Restart" load the newest version
- [x] 1.4 Style the notice and let the row under the game wrap in `app.css`

## 2. Test and guide

- [x] 2.1 Add `apps/studio/test/reload.test.ts`: with the choice off a finished asset leaves the game running and shows the notice, "Load it now" loads it, the choice survives opening the page again, and with it on the next asset reloads the game
- [x] 2.2 Describe the choice in `docs/make-a-game.md`

## 3. Whole-change checks

- [x] 3.1 Run `bun run typecheck`, `bun run lint` and `bun run test` and verify all pass
