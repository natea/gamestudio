# Proposal

## Why

3D games need props. Today the studio can only get them from paid model services (Meshy, Rodin), or from WanGP, which made the wrong shape in the spikes. The `explore-claude-3d` spikes showed the coding agent can write a hard-surface prop as code. Using Sculta, the crate came out right on the first build, in 0.4 s, as a 50 KB GLB, at no cost beyond the agent's own usage. Hullyeah can add baked shading. This change makes that a normal part of a three.js game.

## What Changes

- New three.js games get a `models/` folder. Each `models/<id>.sculta` file is a model the agent writes in Sculta's language. An optional `models/<id>.hull` file bakes ambient occlusion onto it with Hullyeah.
- `bun run build` turns those files into GLBs the game loads, before type-checking. It also writes a preview picture of each model for the agent to look at. A model that fails to build stops the build with its error, like a type error does.
- The game loads a code-built model through the same `model(id)` call as any other model, so game code doesn't change. A code-built id takes the place of a generated one.
- Sculta (`sculta-3d`) and Hullyeah (`hullyeah-3d`) become pinned dev dependencies of the three.js template. They run from npm as WASM, so there are no native installs and no network access at build time.
- The studio gets its own skill folder, beside the vendored gamedev skills. The first skill, `code-models`, teaches the agent when to build a model as code and when to plan it for generation. It also covers how to write one: parts, metres, named materials, a triangle budget, and checking the preview.
- The game instructions (`CLAUDE.md`) get one line saying that a 3D game can build a model in code, pointing to the skill. Code-built ids stay out of `assets/plan.json`, so the studio doesn't offer to generate them.

## Capabilities

### New Capabilities
- `code-models`: 3D models that the game's own code describes and the build turns into game-ready files. Covers where they live, how they are built and checked, how the game loads them, and how they relate to generated assets.
- `studio-skills`: Guides that Game Studio writes and ships itself, installed for every coding agent next to the vendored game development skills.

### Modified Capabilities
<!-- None. game-building and asset-generation are not yet in openspec/specs/; this change adds behavior beside them without changing their requirements. -->

## Impact

- `templates/three/`: `package.json` (dev dependencies, build script), a new `models/` folder with a build script, and `src/assets.ts` (load code-built models first).
- `templates/common/CLAUDE.md`: one line in "Pictures, models and sounds".
- `packages/core/src/project.ts`: `installGuidance` and `skillList` also install studio-owned skills. `Resources` gains a studio skills folder.
- `apps/studio/src/main.ts`, `apps/studio/src/packaged.ts`, `scripts/package.ts`: point at, and package, the new `skills/` folder.
- New top-level `skills/code-models/` (the studio's own skill).
- Tests in `packages/core/test/core.test.ts` and a build test for the three.js template.
- Licenses: Sculta is GPL-3.0-or-later and Hullyeah is MIT OR Apache-2.0. Both run as separate programs during a game's build. Neither ships in the game, and neither license covers the models they produce. The studio itself doesn't link or bundle Sculta.
- Existing three.js games don't get the new dependencies. Only games made from the updated template do.
