# Proposal

## Why

A release is a folder that "runs from any static web server" (`exportRelease` in `packages/core/src/release.ts`). Opening its `index.html` with a double-click shows a blank page, because browsers refuse module scripts and `fetch` from a `file://` address. So the only ways to let someone else play are itch.io or hosting the folder somewhere.

Often the user just wants to send the game to a friend, a child's grandparent or a playtester. One HTML file can go by email, AirDrop or a chat message, opens with a double-click, and works with no internet.

[vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) (MIT, version 2.3.4 on npm, works with Vite 5 to 8) puts a build's JavaScript and CSS inside `index.html`. Its readme says it does not inline files from `public/`, which is where the studio puts a game's pictures, models and sounds, so the studio has to inline those itself.

## What Changes

- The release screen gets a second kind of export: **One file**. It writes `<game>.html`, which holds the code, styles, every asset the game uses and the credits.
- The file passes the **same checks** as a folder release: the licence check, the build, and a playtest of the exact file, opened from `file://` the way the receiver will open it.
- The studio shows the file's **size** and warns above 25 MB, a common limit for email attachments.
- The folder export and the itch.io upload do not change.
- Not included: turning the file into a phone app or desktop program, compressing assets harder to fit a size, and uploading the file anywhere.

## Capabilities

### New Capabilities

- `single-file-release`: exporting a game as one self-contained HTML file that opens from disk, with the same release checks, credits and AI disclosure as a folder release.

### Modified Capabilities

None. `openspec/specs/` is empty. The unarchived `game-release` requirements in `bootstrap-game-studio` keep holding for the folder export, and this change applies the same checks to the new file.

## Impact

- `packages/core/src/release.ts`: `exportSingleFile` beside `exportRelease`, sharing the checks and the credits.
- `templates/*/src/assets.ts`: read the asset index from the page when it is there, before asking for `./assets/index.json`.
- `templates/*/package.json`: `vite-plugin-singlefile` 2.3.4 as a development dependency. It is a build tool and never part of a game, so it needs no credits entry.
- `packages/playtest`: open a `file://` page, without the preview's server.
- `packages/agent-runner/src/build.ts`: a second build mode.
- `apps/studio`: the release screen's new choice, size and warning.
- Games made before this change need the new `assets.ts` lines and the plugin. The studio adds both when the user first chooses One file, as a saved version like any other.
