# Tasks

## 1. Check the ground

- [x] 1.1 Read itch.io's current API docs and terms for page editing and automated use. Verify: findings with links in design.md; stop and ask the user if the terms forbid it.
- [x] 1.2 Record the edit form's fields from a draft page, with personal details removed, as a test page. (Built from the field names and behavior seen on 2026-12-17 and 18, not from a saved copy of the page.) Verify: the test page loads locally and holds every field the spec names.

## 2. Release fixes

- [x] 2.1 Record the checkpoint in each release and upload, and warn on the Release tab when the game is newer. Verify: test that a change after a release shows the warning and a new release clears it.
- [x] 2.2 Rename a game in the studio. Verify: test that credits and disclosure use the new name while id and folder stay the same.

## 3. Page details

- [x] 3.1 Add the page details to `packages/core` with checks for lengths, tags, allowed markup and picture sizes. Verify: unit tests, including scripts and event handlers in the description being refused.
- [x] 3.2 Return the disclosure as separate answers as well as text. Verify: tests for a game with no generated sound and for an unanswered text question.
- [x] 3.3 Tell the agent in `templates/common/CLAUDE.md` how to write `store/page.json` and name moments, and add the request. Verify: run it on a copy of Portico and read the result.

## 4. Pictures

- [x] 4.1 Take a picture of each named moment, and fall back to playtest pictures. Verify: tests with a small game that has moments and one without.
- [x] 4.2 Make the cover from a moment and the title. Verify: test for 630×500, and look at covers for Glowberry, Spellchess and Portico.

## 5. itch.io

- [x] 5.1 Open a visible browser with its own kept profile, detect sign-in, and sign out by deleting it. Verify: tests with a fake login page; folder readable only by the user; path absent from every agent's environment.
- [x] 5.2 Read and fill in the form, including genre and player size, and upload pictures. Verify: tests against the page from 1.2, including a missing field saving nothing.
- [x] 5.3 Compare after saving, and check price and visibility are unchanged. Verify: tests with a page that drops a tag and one that changes visibility.

## 6. Studio

- [x] 6.1 Build the Game page section: draft, edit, pictures, AI answers, compare and confirm, result. Verify: studio tests for each spec scenario, and screenshots at desktop and narrow widths.
- [ ] 6.2 Update `docs/make-a-game.md` and `docs/install.md`. Verify: follow them on a clean settings folder.
- [ ] 6.3 Update one real draft page with the user's go-ahead. Verify: every field matches after a reload and the page is still a draft.
