# Design

## Context

See proposal.md for why. The Play tab shows the game in an iframe keyed by the build number in the studio's state, so a new number replaces the iframe and starts the game over. The studio keeps and serves one built version per game, the newest.

## Goals / Non-Goals

**Goals:**
- A running game is never interrupted when the player has asked for that.
- New versions can be loaded at any moment with one press.

**Non-Goals:**
- Putting new assets into a running game without starting it over. Games load every asset before they start, so each game would need code for it.
- Keeping a player's progress across a reload.
- Delaying the work itself. Assets are still made, tested and saved as checkpoints while the player plays.
- Showing the notice over a game in full screen. The player sees it on leaving full screen.

## Decisions

**Hold the version in the page, not in the studio.** The page remembers which version it is playing and compares it with the newest. Two browsers can then choose differently, and the studio needs no change. Alternative considered: delaying the swap in the studio, which would also hold back the checkpoint and the release.

**On by default.** Someone who isn't playing expects to see the new art appear. Turning it off is one press.

**One choice for all new versions, not only assets.** A change from the chat interrupts a game just as much, and one version can hold both.

**Kept in the browser, for all games.** It is about how a person plays, not about one game.

**Restart loads the newest version.** The studio no longer has the older files, so the older version could not start again. Turning the checkbox back on also loads a waiting version at once.

**Compare the address as well as the build number.** A restarted studio counts builds from the start again, at a new address, so the number alone could match by accident.

## Risks / Trade-offs

- [A game that loads files while it is played can miss one after a newer version replaced it] → The templates load every asset before the game starts. Loading the new version fixes it. If games begin to load files late, the studio would have to keep serving the older version.
- [A player forgets the choice and wonders why new art is missing] → The notice stays under the game until the new version is loaded.
