# Tasks

## 1. Previews load when near the screen

- [x] 1.1 In `assets.tsx`, fetch a version's preview only once its place is within two screens ahead or one behind, checked on any scroll, on resize and once a second, with one shared set of listeners that is removed when nothing is waiting; verify by opening a long Assets tab and watching the Network tab
- [x] 1.2 Keep "Loading…" in the preview's place until then, marked with `data-waiting` so a test can count it, and keep a loaded preview loaded
- [x] 1.3 Add `apps/studio/test/previews.test.ts`: 40 made sprites in a 600-pixel-high window, the far end is not fetched, a picture below the window is, and scrolling to the last asset loads it; verify with `bun test apps/studio/test/previews.test.ts`

## 2. Light preview background

- [x] 2.1 In `app.css`, give picture and 3D previews a light checker in both themes; verify by eye in the dark theme with a dark sprite
- [x] 2.2 In `model.ts`, set the 3D preview's scene background to a light grey; verify by eye with a made 3D model
- [x] 2.3 Check a white or very light sprite and a 3D model on the new background in both themes, and adjust the two checker tones if its edge is lost

## 3. Narrowing the list by type

- [x] 3.1 In `assets.tsx`, add the "Show" row: "All" and one button per type the game has, with counts and `aria-pressed`, left out when there is one type, falling back to "All" when the chosen type is gone
- [x] 3.2 List only the chosen type, in the same order as before
- [x] 3.3 Count and make only the shown type from the "Make N assets" button
- [x] 3.4 Style the row in `app.css`
- [x] 3.5 Add `apps/studio/test/kinds.test.ts`: the choices and their counts, choosing "Sound effects" lists only the sound effect, "All" brings the rest back; verify with `bun test apps/studio/test/kinds.test.ts`
- [x] 3.6 Extend `kinds.test.ts` with a connected host and "Ask before making art and sound" on: with "Sprites" chosen the button counts only sprites and pressing it starts no sound job; verify the test passes

## 4. Running time and the quiet notice

- [x] 4.1 Add `Elapsed` to `bits.tsx`: counts every second from the last figure the studio sent, and after 15 seconds without a new one says there has been no word from the studio, for how long, and that it is still trying
- [x] 4.2 Use it for the work in progress in `app.tsx`, and add the notice's color to `app.css`
- [x] 4.3 Add a browser test: during slow scripted work the time rises between answers; with the studio's answers held back for more than 15 seconds the notice appears, and it goes away when they resume; verify the test passes

## 5. Whole-change checks

- [x] 5.1 Run `bun run typecheck`, `bun run lint` and `bun run test` on the final tree and verify all pass
