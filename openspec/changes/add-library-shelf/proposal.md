# Proposal

## Why

The coding agent writes collisions, physics and camera smoothing from scratch in every three.js game. That costs time and tokens, and the result is weaker than libraries other people have tuned for years. Today it has no other choice:

- It may run only `bun run build`, `playtest` and `ls`, so it can't install anything.
- `installPackages` (`packages/agent-runner/src/build.ts`) returns early once `node_modules/.bin` exists. A library the agent adds to `package.json` is never installed, and the build fails with a missing module.
- The 33 pinned skills name no physics library for three.js. The only web physics skill is `phaser-arcade-physics`. They do teach three's own `EffectComposer` and bloom pass, which ship with three.
- The credits page shows the engine's licence only, and the release check looks at asset models, not code. A library with a non-commercial licence would pass.

The idea comes from a list of 20 open-source game projects ([post](https://x.com/JamesDa55049936/status/2138417351460864376)). Its point: knowing which mature library to reach for beats writing a long prompt.

## What Changes

- A **reviewed library list**, `packages/core/policy/libraries.json`, next to the reviewed model list. Each entry has the npm package, one exact version, the licence, what it is for, which engine it fits, and whether a game you sell may use it.
- The first shelf, with versions and licences read from npm and GitHub on 2026-12-30:

  | Library | Version | Licence | For | Games |
  | --- | --- | --- | --- | --- |
  | `@dimforge/rapier3d-compat` | 0.21.0 | Apache-2.0 | Collisions, gravity, rigid bodies | three.js |
  | `camera-controls` | 3.1.2 | MIT | Smooth follow and orbit cameras | three.js |
  | `lygia` | any | Prosperity 3.0.0 | Shader functions | **Blocked** in a game you sell |

- `postprocessing` (6.39.6, Zlib) is **tried first and added only if it earns its place**. Three's own bloom pass is already installed and already taught, and `postprocessing` only accepts three below 0.188.
- Shelf libraries come **already installed** with a new game. Vite bundles only what the game imports, so an unused library adds nothing to the build.
- Games made before this change get the shelf the next time they are opened.
- The agent gets a studio-written **libraries guide**: when to use each library, a short correct example, and the mistakes to avoid.
- A library that is not on the shelf is **refused with a clear message** during the run, not left to fail in the build.
- The **credits page** names every library the game really uses, with its licence text.
- The **release check** blocks a game you sell that uses a blocked or unreviewed library.
- Not included: letting the user or the agent add any npm package, a screen for editing the shelf, and new engines (Babylon.js, PlayCanvas, LittleJS).

## Capabilities

### New Capabilities

- `game-libraries`: a reviewed set of open-source code libraries that games may use, how they are installed, how the agent learns about them, and how they show up in credits and the release check.

### Modified Capabilities

None. `openspec/specs/` is empty. This change adds to the unarchived `game-release` and `asset-licensing` requirements in `bootstrap-game-studio` and does not change them.

## Impact

- `packages/core`: new `policy/libraries.json` and a reader beside `policy.ts`; `release.ts` credits and `releaseProblems` learn about libraries; a scan of a game's imports.
- `packages/agent-runner`: `installPackages` installs when the game's libraries differ from what is installed, not only when `node_modules` is missing; the repair loop reports an off-shelf import.
- `templates/three/package.json`: two new dependencies, about 15 MB in `node_modules` beside three's 19 MB. `templates/common/CLAUDE.md`: the "do not add any" line is replaced by the shelf rules.
- `installGuidance` in `packages/core/src/project.ts` writes one more skill folder, owned by the studio and not part of the pinned `vendor/gamedev-skills`.
- Other changes build on this one: `add-instant-sounds` (ZzFX) and `add-touch-controls` (nipplejs) add their library as a shelf entry.
