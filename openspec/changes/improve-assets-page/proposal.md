# Proposal

## Why

A game with many assets makes the Assets tab slow and hard to use. Every preview of every version is fetched the moment the tab opens, dark art is shown on a dark page where it can't be seen, and the only way to find the sound effects among 75 assets is to scroll. Separately, the time shown next to running work only moves when the studio answers, so a lost connection looks the same as work that has stopped.

## What Changes

- A preview (picture, sound, 3D model) is fetched only when its place is on the screen or within about two screens of it. Until then it shows "Loading…". Once loaded it stays loaded.
- Pictures, sprites, textures and 3D models are shown on a light background in both the light and the dark theme.
- The Assets tab has a "Show" row with one button per type the game has (Sprites, Music, Sound effects and so on) and "All", each with its count. Choosing a type lists only that type. The row is left out when the game has one type only.
- While one type is shown, the "Make N assets" button makes only assets of that type.
- The time next to running work counts up every second by itself. When the studio has not answered for more than 15 seconds, the page says so next to the time, and keeps trying.

## Capabilities

### New Capabilities
- `asset-browsing`: how the Assets tab lists a game's assets and shows their previews: when a preview is loaded, what it is shown on, and narrowing the list by type.
- `work-progress`: what the page shows about work in progress: how long it has run, and whether the page is still hearing from the studio.

### Modified Capabilities
None. The related requirements (asset generation, game building) are still in the unarchived `bootstrap-game-studio` change, so `openspec/specs/` has nothing to modify yet.

## Impact

- `apps/studio/src/ui/assets.tsx`: loading previews when near the screen, the type filter, and the Make button following it.
- `apps/studio/src/ui/model.ts`: the 3D preview's background.
- `apps/studio/src/ui/bits.tsx` and `app.tsx`: the counting time and its "no word from the studio" notice.
- `apps/studio/src/ui/app.css`: the light preview background, the filter row, the notice's color.
- `apps/studio/test/previews.test.ts` and `kinds.test.ts`: new browser tests.
- No server, API or stored-data changes, and no new dependencies.
