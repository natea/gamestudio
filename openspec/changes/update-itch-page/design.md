# Design

## Context

Three pages have been filled in by a script driving a separate Chrome: Glowberry (5641960), Spellchess (5645529) and Portico (5660283). That script is the starting point. What it taught us:

- The form takes values set by script for the short text, description, tags, AI disclosure, cover and screenshots.
- The genre is a custom menu, and the player size only keeps a value set through the browser's own value setter. Both silently kept the old value when set the simple way.
- Some tags are dropped without a message. `sci-fi` and `threejs` did not stick for Portico.
- Screenshots upload and are listed, but itch.io's default theme hides them on browser games. A setting under Edit theme controls this.

## Goals / Non-Goals

**Goals:** fill in a complete page from the studio; show the change before making it; never lose text the user wrote on itch.io.

**Non-goals:** creating the page, publishing it, price, visibility, devlogs, other stores.

## Decisions

### 1. Drive the edit form in a real browser
itch.io's server API documents reading games and uploads, not editing a page, and butler only uploads builds. Calling the form's private endpoint directly would need the session cookie and break just as easily, with less to see when it does. Checked again on 2026-12-18:

- The [server API](https://itch.io/docs/api/serverside) has no endpoint that changes a game's page. Its only writes are to collections. The legacy reference was not read.
- The [terms](https://itch.io/docs/legal/terms) say nothing about scripts, bots or automated access. They forbid "maliciously manipulating" the interface.
- The [quality guidelines](https://itch.io/docs/creators/quality-guidelines) say "do not use automated systems to mass produce product pages". This updates one existing page at the user's click, and never creates one.
- [robots.txt](https://itch.io/robots.txt) doesn't list `/login`, `/dashboard` or `/game/edit`.

### 2. The user signs in, the studio doesn't
The studio opens itch.io's login page in a visible window with its own profile in `~/.gamestudio/itch-browser`, separate from the user's normal browser. This handles two-step codes and captchas, and no password passes through the studio. **Sign out** deletes the profile. The studio steers this window through a private pipe, not a network port, so no other program can attach to it. The profile holds a live session, so the folder is readable only by the user and never goes into a game folder or to a coding agent.

### 3. The coding agent writes text, it never gets the browser
The agent writes `store/page.json` in Markdown. The studio checks it, moves it to `.studio/page.json` and deletes the agent's file, the same way as asset requests. Going back to an earlier version of the game therefore doesn't undo the user's words. The studio does the filling in. A game runs in its own sandboxed preview and can't reach the signed-in session. An agent isn't told where it is, but this is no wall: agents run under the user's account, and some can read files outside the game's folder. Running agents in isolation is a separate change (`explore-coop-sandbox`). HTML is refused, and the studio's own converter only writes paragraphs, headings, lists, bold, italics and links.

### 4. Pictures come from named moments
The game can offer `window.__studio.moments`: a name and a function that sets up the scene. The studio calls each, waits, and takes a 1600×900 picture. Without any, it uses pictures from the playtest. The cover is 630×500, made from a moment with the title over it, or the user's own picture.

### 5. Read, compare, confirm, save, read again
The studio reads the live form before showing the confirmation. If the page on itch.io differs from what the studio last saved, the confirmation says so, and each field can be kept. After saving it reloads the form and compares. A value that didn't stick is reported by name. Fields edited on itch.io start unticked, so they are kept unless the user chooses otherwise.

Screenshots are only ever added. How the form removes one was never recorded, and deleting a picture the user put there can't be undone.

### 6. Stop when the form looks wrong
Every field must be found before any is changed. If one is missing, nothing is saved, and the studio offers the prepared text and a folder with the pictures to fill in by hand. It checks that the form belongs to the confirmed project and that price and visibility read the same before and after.

### 7. Know when the upload is out of date
A release records the checkpoint it was made from, and an upload records the release. The warning compares the game's files with that checkpoint, so settings, notes and the asset wish list don't set it off. A release from before this was recorded is matched to the newest checkpoint that existed when it was made.

### 8. Keep the page details separate from the itch.io part
The text, pictures and AI answers are stored without itch.io's field names, so a later Steam change can reuse them. Steam itself needs its own process and its own change: a desktop build instead of a web page, a $100 fee per game, a store page and build that Valve reviews, and at least two weeks as "coming soon". Builds can be uploaded by script with SteamCMD; releasing is a button in Steamworks.

## Risks / Trade-offs

- itch.io changes its form → decision 6, plus a check the user can run that reads the form without saving.
- itch.io may object to scripted editing → it runs only on the user's own page, at their click, at human pace. The terms don't forbid it (decision 1).
- Screenshots stay hidden under the default theme → say so next to the result with a link to the setting. The studio doesn't change the theme.

## Settled Questions

1. The studio points to the theme setting for screenshots and doesn't change it.
2. The AI disclosure goes only in itch.io's own field. The user can add it to the description by hand.
