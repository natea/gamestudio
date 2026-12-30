# Proposal

## Why

The studio uploads a game to itch.io but leaves its page empty. The short text, description, genre, tags, cover, screenshots and AI disclosure are filled in by hand, or by asking Claude Code outside the studio, as was done for Glowberry, Spellchess and Portico. The studio already knows most of the answers: it has the game, the agent that wrote it, and the AI disclosure.

Doing Portico on 2026-12-18 also showed two gaps. The uploaded build still had the old title, because the rename came after the release was made and nothing said so. And a game can't be renamed in the studio, so the old name stays in the credits and the disclosure.

## What Changes

- The Release tab gets a **Game page** section with everything an itch.io page needs: short text, description, genre, tags, cover, up to five screenshots, player size and AI disclosure.
- **Write the page** asks the game's coding agent for the text. The user can edit every field.
- The studio takes the screenshots by playing the game. The agent names the moments worth showing. The user picks, reorders, or adds their own pictures.
- The AI disclosure is filled in from the studio's own records, including the question about text, which the user confirms.
- **Update the page…** shows what is on itch.io now next to what will replace it, and saves only after the user confirms.
- The user signs in to itch.io once, in a browser window the studio opens for this. The studio never asks for, sees or stores the password.
- Price, visibility and publishing are never touched. A draft stays a draft.
- The Release tab warns when the game has changed since the release was made or uploaded.
- A game can be renamed in the studio. The new name goes into the credits, the disclosure and the page.

## Capabilities

### New Capabilities
- `store-page`: preparing a game's itch.io page, taking its pictures, and saving it to itch.io once the user confirms.

### Modified Capabilities
None. `openspec/specs/` is still empty because no earlier change is archived. The upload rules in `bootstrap-game-studio` (confirm first, never change price or visibility) keep holding and apply to the page as well.

## Impact

- `packages/core`: page details kept with the project, checks on them, and disclosure as separate answers as well as text.
- `packages/playtest`: opening a visible browser with a kept profile, choosing files, and taking pictures of named moments.
- New `itch-page` module: reading and filling in itch.io's edit form.
- `apps/studio`: the Game page section, its routes, rename, and the out-of-date warning.
- `templates/common/CLAUDE.md`: how the agent writes page text and names moments for pictures.
- Docs: `docs/make-a-game.md` and `docs/install.md`.
- No new dependencies. It uses the installed Chrome, Edge or Chromium that playtests already need.
- Risk: itch.io's documented API has no way to edit a page, so this fills in the same form a person would. It can break when itch.io changes that form; design.md says how it fails safely.
