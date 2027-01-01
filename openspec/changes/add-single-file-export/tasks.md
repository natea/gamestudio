# Tasks

## 1. Try it by hand

- [ ] 1.1 Take one finished game with a picture, a model, a sound effect and music. Build it with vite-plugin-singlefile 2.3.4, inline the assets by hand as `data:` addresses and open the file from disk in Chrome, Safari, Firefox and Edge. Repeat with a 5 MB music track and a 10 MB model. Verify: what works and what does not in each browser is written into design.md.

## 2. Game side

- [ ] 2.1 Both `assets.ts` files read the index from `#studio-assets` when it exists. Verify: browser tests that a page with the element loads without any request for `index.json`, and a page without it behaves as before.
- [ ] 2.2 Add `vite-plugin-singlefile` 2.3.4 to both templates as a development dependency. Verify: the normal build's `dist` is unchanged.

## 3. Build and export

- [ ] 3.1 `packages/agent-runner/src/build.ts`: write `.studio/single.vite.js` and run the single-file build into `.studio/single`. Verify: a test that the output is one `index.html` with no script or stylesheet links, including for a game with a dynamic import.
- [ ] 3.2 `packages/core/src/release.ts`: split `credits()` into body and page; `exportSingleFile` with the asset step, the credits panel and the same order of checks as `exportRelease`. Verify: unit tests for success, a blocked asset, a failed build and a failed playtest, each checking that nothing is left behind on failure.
- [ ] 3.3 `packages/playtest`: open a `file://` address and report any request that is not `data:` or `blob:`. Verify: tests with a good file and a file that fetches `./extra.wasm`.

## 4. Studio

- [ ] 4.1 Release screen: the One file choice, the size, the three largest assets and the 25 MB warning. Verify: a browser test that exports a small game and a game padded past 25 MB.
- [ ] 4.2 First use on an older game: add the `assets.ts` lines and the plugin, install, build, and save a checkpoint, or stop with the message from design decision 8. Verify: tests with a game folder from before the change and one with a rewritten `assets.ts`.

## 5. Whole-flow check

- [ ] 5.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. Export Glowberry or Spellchess as one file and send it to another computer. Verify: it plays there with a double-click and the network turned off.
- [ ] 5.2 Update `docs/make-a-game.md` with the new export and when to choose it over itch.io. Verify: the steps work as written.
