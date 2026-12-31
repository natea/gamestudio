# Design

## Context

See proposal.md for why. What shapes the approach:

- `exportRelease` checks licences, builds, copies `dist` to a work folder, writes `credits.html`, adds a Credits link to `index.html`, playtests the work folder, then moves it into place.
- A build's `dist` holds `index.html`, hashed JavaScript and CSS under `assets/`, and the game's own assets copied from `public/assets/`: an `index.json` that maps each id to a file, and the files.
- `assets.ts` does `fetch("./assets/index.json")`, then loads each file by its address: pictures as textures, models with `GLTFLoader`, sounds with `fetch` and `decodeAudioData`.
- The game's `vite.config.js` sets `base: "./"`. It is game code and the agent may change it.
- The playtest serves a folder with a strict Content-Security-Policy and a sandbox. A file opened from disk has neither.
- vite-plugin-singlefile 2.3.4, from its readme: it inlines all JavaScript and CSS, turns on the build settings that make that possible (one chunk, no size limit for inlined imports), and leaves `public/` files alone.

## Goals / Non-Goals

**Goals:**

- One file that plays when double-clicked, offline, in Chrome, Safari, Firefox and Edge.
- No way to export a file that skipped a release check.
- No difference in how the game plays.

**Non-Goals:**

- Small files. Base64 makes assets a third larger, and that is accepted.
- Hosting the file on a web server. The folder export loads faster there.
- Saving progress across copies of the file. Browser storage for `file://` pages differs per browser, and the template already tells games to carry on without it.

## Decisions

1. **The plugin handles code, the studio handles assets.** The build runs with vite-plugin-singlefile, which gives one `index.html` with all JavaScript and CSS inside. The studio then reads `dist/assets/index.json`, turns each listed file into a `data:` address, and writes the result into the page as `<script type="application/json" id="studio-assets">`. Alternative: have the studio inline the scripts too, with no plugin. Rejected: a game with a dynamic `import()` builds to several chunks, and making Vite emit one chunk is exactly what the plugin's settings do.

2. **`assets.ts` looks in the page first.** If `#studio-assets` exists, its content is the index and each `file` is already a full `data:` address; otherwise it fetches `./assets/index.json` as today. The rest of the loader does not change: `fetch`, `GLTFLoader` and image loading all accept `data:` addresses. This is the only change to game code.

3. **The studio supplies the build settings, not the game.** The studio writes `.studio/single.vite.js`, which imports the game's own `vite.config.js`, adds the plugin and sets the output folder to `.studio/single`. The single-file build is `vite build --config .studio/single.vite.js`. The game's config stays the agent's, and the normal `dist` is not touched. The plugin is a development dependency of the game so that Vite can find it.

4. **Credits go inside the file.** The same HTML that `credits()` makes is placed in a hidden panel, and the Credits link opens the panel instead of `./credits.html`. `credits()` is split so both exports share the body.

5. **Playtest the real thing, the real way.** The playtest gets a mode that opens a `file://` address directly, with the same key pass, state checks and frame-rate floor. It adds one check: any request to an address that is not `data:` or `blob:` is a problem, because it will fail for the receiver or reach the internet.

6. **One function, same order of checks.** `exportSingleFile(root, target, checks, text)` runs `releaseProblems`, the single-file build, the asset step, the credits step and the `file://` playtest in a work folder, and moves the file into place only when all pass. A failure changes nothing, as with the folder export.

7. **Size is shown, never enforced.** After export the studio shows the size and the three largest assets. Above 25 MB it adds a note that many email services will refuse the file.

8. **Older games are updated on first use.** Choosing One file on a game whose `assets.ts` lacks decision 2's lines, or whose `package.json` lacks the plugin, has the studio add them, install, build and save a checkpoint named "Ready for one-file export". If `assets.ts` was changed so much that the lines can't be placed, the export stops and says to ask the agent to "make the game work as one file".

## Risks / Trade-offs

- [A browser treats a big `data:` address differently from a file] → Task 1.1 tries a 5 MB music track and a 10 MB model in the four browsers before any other work.
- [Libraries that load their own extra files, such as a WebAssembly file or a worker] → The `file://` playtest catches them through decision 5's check. Rapier's `-compat` build, the one `add-library-shelf` proposes, carries its WebAssembly inside the JavaScript.
- [Memory use roughly doubles while assets are decoded from text] → Acceptable for small games; the size note helps the user notice a heavy one.
- [The file is easy to pass around without its licence terms] → The credits and model notices travel inside it.

## Open Questions

- Whether to offer the file on the game's itch.io page as a download as well. Not in this change.
