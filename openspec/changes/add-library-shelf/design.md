# Design

## Context

See proposal.md for why. What shapes the approach:

- The agent's commands are fixed per agent (`--allowedTools "Bash(bun run build),Bash(playtest),Bash(ls:*),Skill"` in `claude.ts`, the same idea in the other adapters). Adding an install command would have to be done five times and would let the agent pull any package.
- `templates/three/package.json` pins `three` 0.187.0. `templates/phaser/package.json` pins `phaser` 4.3.0. Neither template ships a lockfile.
- `credits()` in `packages/core/src/release.ts` reads one licence file, from `node_modules/<engine>`.
- `packages/core/policy/models.json` and `policy.ts` already hold a reviewed list with `allowed`, `conditional` and `blocked` classes, a review date and a link. The library list copies that shape.
- `installGuidance` rewrites `.claude/skills` and `.agents/skills` before each request from the pinned skills, whose hashes are checked against `vendor/gamedev-skills/pin.json`. A studio guide can't live inside that folder.
- The preview's Content-Security-Policy already allows `'wasm-unsafe-eval'` (`packages/playtest/src/serve.ts`), which Rapier's WebAssembly needs.

Facts about the libraries, read on 2026-12-30:

- `@dimforge/rapier3d-compat` 0.21.0, Apache-2.0, 15 MB unpacked, no dependencies. The `-compat` build carries its WebAssembly inside the JavaScript, so there is no separate `.wasm` file to serve.
- `postprocessing` 6.39.6, Zlib, 2.8 MB, peer `three >= 0.168.0 < 0.188.0`.
- `camera-controls` 3.1.2, MIT, 0.4 MB, peer `three >= 0.126.1`.
- `lygia` 1.4.1: Prosperity Public License 3.0.0. Free for non-commercial use, 30-day trial for commercial use, paid Patron licence after that.

## Goals / Non-Goals

**Goals:**

- A three.js game can use real physics and a smooth camera in its first version, with no install step.
- Every library in a released game is one a person reviewed, at one exact version, and is named in the credits.
- Adding a library to the shelf later is one entry, one guide section and one test.

**Non-Goals:**

- Any npm package on request. That needs a user approval flow and belongs with `explore-coop-sandbox`.
- A shelf for Phaser in this change. Phaser has Arcade and Matter physics, cameras and tweens built in. The list's Phaser-relevant ideas are in `add-instant-sounds` and `add-touch-controls`.
- New engines. Each one multiplies templates, guides and tests.

## Decisions

1. **Install the shelf with every game, not on demand.** The template's `package.json` lists the shelf libraries for its engine. The existing line in `CLAUDE.md`, "Dependencies are already installed", stays true and the agent needs no new command. Vite leaves out what the game never imports. Alternative: the agent asks for a library in a file and the studio installs it between steps. Rejected: the agent builds and playtests inside one run, so the library must be there before the run starts.

2. **The studio owns the dependency lists.** After each run the studio compares `dependencies` and `devDependencies` in `package.json` with what the template and shelf say. A difference is put back and the agent is told. Alternative: protect all of `package.json`. Rejected: the agent may need the `name` or a script.

3. **Find what a game uses by reading its imports.** The studio scans `src/**/*.{ts,js}` for bare import names (`import ... from "x"`, `export ... from "x"`, `import("x")`) and maps each to a package name. The engine and its add-ons are always fine. A shelf package is recorded as used. Anything else is a problem line for the repair loop: "`matter-js` is not available. Use `@dimforge/rapier3d-compat` for physics, or write it yourself." Alternative: read the bundle's module list through a Vite plugin. Rejected for now: the game's `vite.config.js` belongs to the agent, and the scan needs no build.

4. **`libraries.json` copies `models.json`.** Fields: `id`, `package`, `version`, `engines`, `class` (`allowed` or `blocked`), `license`, `use`, `link`, `reviewed`, and `terms` for a blocked entry. A blocked entry exists so the agent's message and the release check can explain why, with a link.

5. **Reinstall when the lists change, not only when `node_modules` is missing.** `installPackages` writes a small stamp in `.studio/` with a hash of the two dependency lists and runs `bun install` when the hash differs. This also brings old games up to date: opening one adds the missing shelf entries to its `package.json`, and the next build installs them.

6. **The guide is a studio skill named `libraries`.** `installGuidance` writes it next to the pinned skills. It has one section per library: when to use it, when not to, a 15-line example that fits the template, and its known traps. `CLAUDE.md` points to it in one line. The traps to cover first:
   - Rapier: `await RAPIER.init()` before anything else; step the world on a fixed timestep; keep meshes and bodies in one list so they can't drift apart.
   - camera-controls: call `CameraControls.install({ THREE })` once; call `update(delta)` every frame.

7. **Credits list the libraries the scan found.** `credits()` reads the licence file of each used package from `node_modules` and adds a section per library, under the engine. A used library with no licence file blocks the export with the same message the engine has today.

8. **The release check treats a library like a model.** For a game with intent `commercial`, a used library that is `blocked` or not on the list is a finding with the licence name and link. A `non-commercial` game is not blocked, as with models.

## Risks / Trade-offs

- [The import scan misses a name built at run time] → Such an import can't be bundled by Vite either, so the build fails and the agent sees it.
- [Rapier's embedded WebAssembly makes a game's download bigger] → Task 1.1 measures the built size of a game with and without it and writes the number into the guide, so the agent uses Rapier when the game needs it and not for a card game.
- [A library caps the engine version, as `postprocessing` does with three below 0.188] → A test fails when a shelf library's peer range does not include the template's engine version, so an engine bump can't silently break the shelf.
- [A shelf version gets a security fix] → Versions are exact and changing one is a reviewed edit to `libraries.json`, the same as a model review.
- [About 15 MB more per three.js game on disk] → Accepted. Phaser alone is 121 MB.

## Open Questions

- Whether `postprocessing` joins the shelf. The pinned skills `threejs-materials-lighting` and `game-visuals` already teach three's own `EffectComposer`, `OutputPass` and `UnrealBloomPass`. Two libraries with a class called `EffectComposer` could confuse the agent, and `postprocessing` holds the template at three 0.187. In its favour: it merges effects into one pass and has depth of field and colour grading. Task 1.2 measures both on the same scene and records the answer here.
- Which libraries come next. Candidates from the same list, each needing a try-out first: `@dgreenheck/ez-tree` 1.1.0 (MIT, procedural trees, 24 MB with textures), the 00GameDevs VFX library (MIT, 109 procedural effects, installed from GitHub and not from npm), and `animejs` 5.1.0 (MIT, lists `three` as a peer dependency).
