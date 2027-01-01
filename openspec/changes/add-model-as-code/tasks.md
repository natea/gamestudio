# Tasks

## 1. Template: dependencies and model build

- [ ] 1.1 Add `sculta-3d@0.5.1` and `hullyeah-3d@0.4.0` as exact dev dependencies in `templates/three/package.json`, and change `build` to `bun models/build.ts && tsc && vite build`. Verify: a game made from the template installs with `bun install`, and record the added `node_modules` size in this task.
- [ ] 1.2 Write `templates/three/models/build.ts`. It builds each `<id>.sculta` to `public/models/<id>.glb` with `--strict --scene`, renders `models/.preview/<id>.png`, runs `<id>.hull` through Hullyeah (`--load`) when present, writes `public/models/index.json`, removes outputs whose source is gone, and skips unchanged models. Verify: with the spike crate copied in as `models/crate.sculta`, `bun run build` produces `dist/models/crate.glb` and `models/.preview/crate.png`.
- [ ] 1.3 Make model errors fail the build with `models/<id>.sculta: <tool output>` and a non-zero exit. Verify: a crate with a deliberate syntax error makes `bun run build` exit non-zero, and the output names the file and line.
- [ ] 1.4 Confirm the build works offline. Verify: run `bun run build` in a made game with networking off (or `--offline` with an empty cache dir) and it succeeds.
- [ ] 1.5 Add `public/models/` and `models/.preview/` to `templates/common/gitignore`. Verify: `git status` in a made game shows neither after a build.
- [ ] 1.6 Add a one-paragraph `templates/three/models/README.md` pointing to the `code-models` skill, so the folder exists in new games. Verify: present in a new game.

## 2. Template: loading

- [ ] 2.1 Change `loadAssets` in `templates/three/src/assets.ts` to fetch `./models/index.json` (a missing file means none) and load listed `model` ids from `./models/` through `loadModel`, ahead of the studio asset. Verify: with both a studio `crate` asset and `models/crate.sculta`, `playtest` shows the code-built crate. With no `models/` files the game behaves as before.
- [ ] 2.2 Confirm part names and materials survive loading. Verify: in a playtest, `model("crate")` has children named `frame`, `panel_0`, … and materials named as in the file.
- [ ] 2.3 Confirm the release has no tools, sources or previews. Verify: `dist/` after `bun run build` holds `models/*.glb` and `models/index.json`, with no `.sculta`, `.hull`, `.png` previews, `sculta` or `hullyeah` code (grep the bundle).

## 3. Studio-owned skills

- [ ] 3.1 Add the top-level `skills/` folder and `Resources.studioSkills`, set in `apps/studio/src/main.ts` and `apps/studio/src/packaged.ts`, and shipped by `scripts/package.ts`. Verify: `bun scripts/package.ts` output contains `skills/code-models/SKILL.md`.
- [ ] 3.2 Make `installGuidance` copy studio skills after vendored ones into `.claude/skills` and `.agents/skills`, throwing on a name clash. Make `skillList` include them. Verify: new tests in `packages/core/test/core.test.ts`. A created game has `.claude/skills/code-models/SKILL.md` and `.agents/skills/code-models/SKILL.md`, `AGENTS.md` lists `code-models`, and a clashing name throws. Run `bun test packages/core`.
- [ ] 3.3 Confirm vendored files are untouched. Verify: `bun scripts/vendor-skills.ts` (or the pin hash check it runs) still passes, with no diff under `vendor/gamedev-skills`.

## 4. The code-models skill and instructions

- [ ] 4.1 Write `skills/code-models/SKILL.md` (frontmatter `name`, `description`) covering when to use it, how to write a model, the check loop with the preview, and the optional `.hull` bake with its trade-offs, as in design.md. Verify: frontmatter parses in `skillList`, and the description appears in `AGENTS.md`.
- [ ] 4.2 Add `skills/code-models/references/sculta-cheatsheet.md`, trimmed from `sculta-3d spec` at 0.5.1, and `references/crate.sculta` (the spike's crate). Verify: `bunx sculta-3d@0.5.1 eval --strict --scene references/crate.sculta` succeeds, and every op named in the cheatsheet appears in `sculta-3d spec` output.
- [ ] 4.3 Add the line to "Pictures, models and sounds" in `templates/common/CLAUDE.md`. Verify: a new game's `CLAUDE.md` contains it, and the existing core tests still pass.

## 5. End-to-end check

- [ ] 5.1 In a game made by the studio from the updated template, ask the agent for "a crate the player can push" and let it run. Verify: the agent writes `models/crate.sculta`, the build check passes, and the preview shows the crate. Record time, triangle count and GLB size in the change.
- [ ] 5.2 Run the full test suite (`bun test`). Verify: all green.

## Workflow follow-up

- Open a PR from branch `add-model-as-code` once tasks are done.
- Archive `explore-claude-3d` and this change after merge.
