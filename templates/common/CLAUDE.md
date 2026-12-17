# {{NAME}}

A {{DIMENSION}} web game with {{ENGINE}}, TypeScript and Vite. You are changing it for a person who may not code.

## Working here

- Start with the `router` skill (`.claude/skills/router/SKILL.md`, the same as `.agents/skills/router/SKILL.md`) and follow the skill it points to.
- Stay inside this folder. Use `bun`, not npm. Dependencies are already installed; do not add any unless the request needs one.
- `bun run build` type-checks and builds. `playtest` builds, opens the game in Chrome, presses keys and reports errors. Run it before you finish and fix what it finds.
- Do not use git and do not publish. Game Studio saves checkpoints and handles releases.
- Never edit `studio.json`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`, `.agents/`, `.cursor/` or `.studio/`. Game Studio writes them, and a change that touches them is undone.
- The preview isolates the page. Load pictures through `src/assets.ts`, or set `crossOrigin = "anonymous"` on your own, or WebGL refuses them.
- Browser storage can be blocked, as it is in the studio's preview. Wrap every use of `localStorage` in `try`/`catch` and carry on without it.
- Keep the engine, saved player data and everything the request does not mention.
- End with one short paragraph saying what the player will notice. No file names.

## Pictures, models and sounds

The game loads every asset by id and works before any of them exist, using placeholders.

- List each id the game uses in `src/used-assets.ts`, with its type and size in the game. Load and use it through `src/assets.ts` and `src/sound.ts`.
- Describe the same ids in `assets/plan.json`, so Game Studio can offer to generate them:
  `[{ "id": "fox", "type": "sprite", "purpose": "The player", "description": "A brave fox with a red scarf, side view, facing right" }]`
- Types: `image` (backgrounds), `sprite` (transparent cutouts), `texture` (tiling surfaces), `model` (static 3D models), `music`, `sfx`, `voice`. Ids use lowercase letters, numbers and dashes.
- Sprites are single pictures without animation frames. Animate them in code by moving, squashing and rotating. Models have no skeleton, so never ask for a rigged character.
- Never edit `assets/manifest.json`, `assets/versions/` or `public/assets/`. Game Studio writes them.
- Do not download assets or load anything from the internet.

## The playtest hook

`window.__studio.state()` in `src/main.ts` returns a small plain object that shows what the game is doing. Keep it working and include the player's position and the game's phase. Pressing the keys in `window.__studio.keys` must change the state. The game must also start, or be startable, with those keys.
