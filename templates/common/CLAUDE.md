# {{NAME}}

A {{DIMENSION}} web game with {{ENGINE}}, TypeScript and Vite. You are changing it for a person who may not code.

## Working here

- Start with the `router` skill (`.claude/skills/router/SKILL.md`, the same as `.agents/skills/router/SKILL.md`) and follow the skill it points to.
- Stay inside this folder. Use `bun`, not npm. Dependencies are already installed; do not add any unless the request needs one.
- `bun run build` type-checks and builds. `playtest` builds, opens the game in Chrome, presses keys and reports errors. Run it before you finish and fix what it finds.
- `bun run build`, `playtest` and `ls` are the only commands you can rely on. Type them exactly, one at a time, with no `&&`, pipes or `2>&1`. Any other command is refused every time, so don't retry it: read, search and edit with your file tools.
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

## Attached files

The user can attach files to a request: screenshots, reference pictures, sounds and more. The request lists each one under `.studio/attachments/`. Open every attached file before you change anything, and look at pictures with your file reading tool. They are feedback, not part of the game: never edit, move or load them from the game. If the user wants one used as an asset, tell them to choose "Use my own file" for that asset on the Assets tab.

## Asking for a new version of an asset

When the user wants an asset that already exists to look or sound different, don't change the code to hide the problem. Ask Game Studio for a new version by writing `assets/redo.json`:
`[{ "id": "fox", "note": "A deeper orange coat, with the markings still clear", "references": [".studio/attachments/<file>"] }]`

- `id` is an asset that already exists. `note` says what to change, in a sentence the picture or sound maker can act on.
- Add `"description"` with the full new description when the asset itself should change for good, not just this version.
- `references` is optional: pictures the user attached that show what they want. Use only files listed with the request.
- Game Studio reads the file after your change passes its test, then deletes it. The new version replaces the old one in the game only after it passes its own test.

## The game's store page

Only when a request asks for the store page, write its text in `store/page.json`:
`{ "short": "One line that makes someone want to play", "description": "Markdown", "genre": "Puzzle", "tags": ["first-person", "physics"] }`

- Describe the game as it is now. Read the code for the real rules, controls and ending, and promise nothing that isn't there.
- `short` is at most 120 characters. `description` uses paragraphs, `##` headings, `-` lists, `**bold**` and `https://` links, never HTML. Start with what the player does, then add "How to play" with the controls.
- `genre` is one of: Action, Adventure, Card Game, Educational, Fighting, Interactive Fiction, Platformer, Puzzle, Racing, Rhythm, Role Playing, Shooter, Simulation, Sports, Strategy, Survival, Visual Novel, Other.
- `tags` are up to 10 common store tags in lowercase with dashes. Leave out the game's name, the genre and anything that doesn't fit.
- Leave out prices, release dates and how AI was used. Game Studio adds the AI disclosure.

Also give the game moments for its screenshots: `window.__studio.moments`, a list of up to 6 such as `{ name: "Red beam", show() { ... } }`. Each `show()` puts the running game straight into a scene worth a picture, from any state, and sets everything it needs: phase, positions, camera and score. It hides menus and holds the scene for at least two seconds without the player losing. Use the game's own code for this and change nothing about how it plays. Pick different places and situations, and show the game at its best.
