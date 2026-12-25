# Design

## Context

See proposal.md for why. The evidence is in `openspec/changes/explore-claude-3d/design.md`, spike 2, and `spike/sculta/`.

How things work today, as far as this change needs:

- Games are made by copying `templates/common` and then `templates/<engine>` (`packages/core/src/project.ts`, `createProject`). The three.js template's `build` script is `tsc && vite build`.
- The studio builds a game by running `bun --bun run build` (`packages/agent-runner/src/build.ts`). Its build check and `playtest` use the same build. The Claude Code agent may only run `bun run build`, `playtest` and `ls` (`packages/agent-runner/src/claude.ts`). So anything the agent needs has to happen inside `bun run build`.
- Games load assets by id: `src/assets.ts` reads `public/assets/index.json`, which the studio writes. `public/assets/**` and `assets/manifest.json` are files only the studio writes. Missing assets become placeholder boxes.
- Skills come from one vendored, pinned copy (`vendor/gamedev-skills`, `scripts/vendor-skills.ts`). `installGuidance` copies them into `.claude/skills` and `.agents/skills`, and `skillList` writes their list into `AGENTS.md`/`GEMINI.md`. `Resources.skills` points at the vendored folder, and `scripts/package.ts` ships it.

## Goals / Non-Goals

**Goals:**
- An agent can add a prop to a three.js game by writing one small text file, and see it in the game after the next build.
- The agent can look at what it built: a preview picture it can read, plus the build's own checks.
- Nothing changes for games that don't use it.

**Non-Goals:**
- Painted wear or textures from a picture model (spike 2 found this still needs a texture model or Meshy).
- Characters, rigging or animation.
- A studio UI for code-built models. They show up in the game, not in the asset panel.
- Phaser games.
- Upgrading existing three.js games with the new dependencies.

## Decisions

### Sculta and Hullyeah as pinned dev dependencies, run as programs
`templates/three/package.json` adds `sculta-3d` and `hullyeah-3d` at exact versions (0.5.1 and 0.4.0, the ones the spike used). The build runs their bundled CLIs (`node_modules/.bin/sculta-3d`, `hullyeah-3d`) as child processes.
- *Why:* "Dependencies are already installed" is a rule in the game's instructions, and builds must work offline. `bunx` with no local install would fetch from the network.
- *Why child processes, not their JS APIs:* this keeps GPL-3.0 Sculta a separate program (aggregation), with no linking into game or studio code. It also uses the same CLI surface the spike checked.
- *Alternative:* add them to the studio and pass paths in. Rejected because each game would depend on the studio's install, and older games would break when the studio upgrades.

### `models/build.ts`, run first in `bun run build`
The template's build becomes `bun models/build.ts && tsc && vite build`. The script:
1. For each `models/<id>.sculta`, runs `sculta-3d eval --strict --scene --out <tmp>.glb --render models/.preview/<id>.png models/<id>.sculta`.
2. If `models/<id>.hull` exists, runs `hullyeah-3d eval --strict --load <tmp>.glb --out <tmp>.glb models/<id>.hull`, and renders its preview too. The `.hull` script starts from `mesh` (the WASM build's `--load` input). The skill and a template example document this quirk.
3. Writes the final GLBs to `public/models/<id>.glb`, and writes `public/models/index.json` (`{ "<id>": "<id>.glb" }`).
4. On any failure it prints `models/<id>.sculta: <tool output>` and exits non-zero. It deletes models whose source file is gone.
- *Why `public/models/`:* Vite copies `public/` into the build, and the studio doesn't own that folder (only `public/assets/**`).
- *Why the previews go in `models/.preview/`:* outside `public/`, so they never ship. The agent can read them with its file tool.
- *Alternative:* a Vite plugin. Rejected because it ties the step to Vite's lifecycle and hides errors in plugin output. A plain script is easier for the agent to read and run.

### Generated outputs are git-ignored
The template's `gitignore` adds `public/models/` and `models/.preview/`. The source files are the truth, and every build makes the outputs again. The studio's checkpoints then stay small, and restoring a checkpoint gives the models that match its source.

### Loading: code-built models first
`loadAssets` in `templates/three/src/assets.ts` also fetches `./models/index.json`. For a `model` id listed there, it loads `./models/<file>` instead of the studio asset. It goes through the same `loadModel`, so the model is grounded, centred and casts shadows, with names and materials kept.
- *Why code first:* when the agent writes a code model for an id, it means it. Switching back means deleting the file, which is clear. The other way round, a stale generated asset would silently hide the code.

### Studio-owned skills in a top-level `skills/` folder
A new `skills/<name>/SKILL.md` tree in the repo, in the same format as the vendored skills. `Resources` gets `studioSkills`. `installGuidance` copies vendored skills, then studio skills, into each skill folder, and throws if a name already exists there. `skillList` reads both folders. `apps/studio/src/main.ts`, `packaged.ts` and `scripts/package.ts` add the folder.
- *Why not add the skill to the vendored copy:* `scripts/vendor-skills.ts` replaces it on every pin update, and the pin file holds hashes of upstream files.
- *Why not send it upstream:* it's specific to the studio's template and its `models/` convention. A generic Sculta skill could go upstream later.

### The `code-models` skill
`skills/code-models/SKILL.md` plus `references/sculta-cheatsheet.md` (a trimmed `sculta spec` with the selectors, `inst`, `mat`, `intent` and `--scene`) and `references/crate.sculta` (the spike's crate). It covers:
- **When:** crates, doors, furniture, machines, pickups, simple buildings, anything made of boxes, cylinders and bevels. Not creatures, characters, plants or detailed worn surfaces. Plan those in `assets/plan.json` for generation.
- **How:** metres with Z up. Ground at z = 0 (the loader re-grounds anyway). Name parts and materials so game code can recolor them. Use `inst()` for repeats. Keep a triangle budget (a prop under 3k, a hero prop under 10k). Mark intended contacts with `intent("seated")`.
- **Check:** run `bun run build`, read `models/.preview/<id>.png`, fix only the lines that need it, and rebuild. Two passes at most.
- **Optional bake:** add `<id>.hull` with `weld(preserve_parts=true) | uv_pack() | bake_maps(res=512)` when the prop should look grounded. Know that it merges the parts into one material, so they can't be recolored separately, and adds about 0.5 to 1.5 MB.

### Instructions line
`templates/common/CLAUDE.md`, "Pictures, models and sounds", gets: "In a 3D game, a model made of simple solid parts can be built in code instead: read the `code-models` skill. Leave code-built ids out of `assets/plan.json`." It sits in an existing section, so existing games don't get it through `refreshInstructions` (on purpose, because they lack the dependencies).

## Risks / Trade-offs

- [The tools are young (v0.5 and v0.4) and the language may change] → Exact pins. The skill's cheatsheet matches the pinned version. Updating is a deliberate template change, like three.js.
- [Install size: two WASM packages per game] → Measure during implementation, and record it in tasks. The spike's `bun install` was under 1 s.
- [The build gets slower] → Sculta takes about 0.4 s per model and Hullyeah about 1.6 s at 1024². Default bakes are 512², and the script skips a model whose source and output haven't changed (mtime check).
- [The agent writes code models for things that should be generated] → The skill's "when" list. The studio still offers generation for every id in the plan.
- [Hullyeah's WASM CLI quirks (`--load`, a script starting from `mesh`)] → Hidden behind `models/build.ts`. The skill documents the one line the agent writes.
- [Weapon props and other content rules] → Code-built models are game code, under the same rules as the rest of the game. Nothing new is generated by a third party.

## Migration Plan

Template-only for games. New three.js games get it, and existing games are untouched. Studio skills install into every game when it opens, which is harmless for games without `models/`. To roll back, revert the template and the `skills/` install. Games already made keep working, because their own `package.json` has the dependencies.

## Open Questions

- Should the studio's asset panel show code-built models (read-only, with their preview)? This can be added later without changing the build or the specs above.
- Should a future `sculta-3d` MCP server be offered to agents that support MCP, for faster check-and-fix loops than full builds?
