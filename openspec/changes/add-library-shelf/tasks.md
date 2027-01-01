# Tasks

## 1. Try the libraries in a real game

- [ ] 1.1 In a scratch three.js game from the template, add Rapier (falling crates) and camera-controls (follow camera) by hand. Run the studio's playtest in the isolated preview. Verify: no console errors, frame rate above 30, and the built size with and without each library written into design.md.
- [ ] 1.2 On the same scene, make bloom plus a vignette twice: with three's own passes and with `postprocessing` 6.39.6. Verify: frame rate, built size and lines of code for both are in design.md, with a yes or no on adding `postprocessing` to the shelf.
- [ ] 1.3 Read the licence files in `node_modules` and confirm the names `credits()` will look for. Verify: the file names are noted in design.md.

## 2. The list

- [ ] 2.1 Add `packages/core/policy/libraries.json` with the three entries and a reader with types beside `policy.ts`. Verify: unit tests for finding an entry by package name, including scoped names and sub-paths such as `three/addons/...`.
- [ ] 2.2 Test that every allowed entry's peer range includes its engine's template version, read from `templates/*/package.json` and the package's own `package.json`. Verify: the test fails for a made-up entry whose peer range stops below the template's three version.

## 3. Installing

- [ ] 3.1 Add the two libraries to `templates/three/package.json` at exact versions. Verify: a new game builds and its `dist` is unchanged in size.
- [ ] 3.2 Replace the `node_modules/.bin` check in `installPackages` with a stamp of the dependency lists in `.studio/`. Verify: tests that a changed list reinstalls and an unchanged one does not.
- [ ] 3.3 On opening a game, add missing shelf entries for its engine to `package.json`. Verify: a test with a game folder from before the change.

## 4. Checking what a game uses

- [ ] 4.1 Import scan in `packages/core`: bare names from `import`, `export ... from` and `import()` in `src/`. Verify: unit tests with static, dynamic, type-only and commented-out imports.
- [ ] 4.2 After each run, restore the dependency lists if the agent changed them and report off-shelf and blocked imports to the repair loop in `packages/agent-runner/src/loop.ts`. Verify: tests with a fake agent that imports `matter-js`, and one that edits `package.json`.

## 5. Guidance

- [ ] 5.1 Write the `libraries` skill with a section per library and have `installGuidance` install it for every agent. Update `templates/common/CLAUDE.md`. Verify: a test that the skill is present in `.claude/skills` and `.agents/skills` and survives the vendored-skills hash check.
- [ ] 5.2 With one real agent, ask for "a marble that rolls down a ramp and knocks over a stack of crates, and a camera that follows the marble". Verify: the game uses Rapier and passes the playtest. Needs the user's go-ahead, because it uses their agent account.

## 6. Credits and release

- [ ] 6.1 `credits()` adds a section for each used library with its licence text. Verify: tests for a game with two libraries, with none, and with a missing licence file.
- [ ] 6.2 `releaseProblems` reports blocked and unlisted libraries for commercial games. Verify: tests for LYGIA in a commercial game, the same in a non-commercial game, and an unlisted package.

## 7. Whole-flow check

- [ ] 7.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. Export the game from 5.2. Verify: the credits page shows each library the game uses and the exported folder passes its playtest.
- [ ] 7.2 Update `docs/make-a-game.md` with one paragraph on what the shelf holds. Verify: the page reads correctly beside the running studio.
