# Proposal

## Why

Every game the studio makes is for one player on one screen. "Send a friend a link and play together" is a kind of game it can't make at all. That normally needs a game server that someone has to run and pay for. The studio has no server and should not grow one.

[Trystero](https://github.com/dmotz/trystero) (MIT, version 0.27.1 on npm) connects browsers directly over WebRTC. By its docs, public relays are used only for the first handshake: they see hashed room names and encrypted connection offers, and game data then flows between the players. The default relays are public Nostr servers, with no account or key.

It also cuts across three rules the studio is built on:

- A game "may load its own files and nothing else" (`packages/playtest/src/serve.ts`). The preview's Content-Security-Policy has `connect-src 'self'`, so a relay can't be reached.
- The agent is told "do not load anything from the internet" (`templates/common/CLAUDE.md`).
- The playtest plays one page. A two-player game needs two.

So this is an exploration. A time-boxed spike answers whether it works well enough, and the build waits on a go or no-go.

## What Changes

- **Spike first, with a go or no-go.** Build one turn-based and one real-time two-player game by hand with Trystero. Measure how often and how fast two browsers on different networks connect. Find out what the preview's sandbox, itch.io's game frame and the playtest need. Write the findings into design.md and decide.
- If the spike says go:
  - A game can be marked **multiplayer**. Only then may it reach the internet, and only the listed relay addresses.
  - The template gets a studio-written **`src/net.ts`**: make a room, show an invite link, join from the link, send and receive, and know when the other player leaves. One player's browser is the host and owns the game's state.
  - The preview gets a **second player** view, and the playtest opens **two pages** and checks that a key press in one changes the state in the other.
  - The user is told **what leaves the computer**: players' network addresses are visible to each other and to the relays.
  - The store page says the game needs the internet and how many players it takes.
  - A multiplayer game still starts and can be tried alone, so a visitor without a friend sees more than a waiting screen.
- Not included at any stage: a game server, accounts, matchmaking with strangers, chat, voice, and more than four players.

## Capabilities

### New Capabilities

- `peer-multiplayer`: games for two to four players who connect browser to browser from an invite link, the limits on what such a game may reach, how it is previewed and playtested, and what the user and players are told.

### Modified Capabilities

None. `openspec/specs/` is empty. The unarchived "Isolated preview" requirement in `bootstrap-game-studio` keeps holding for every game that is not marked multiplayer. For a marked game this change narrows the opening to a fixed list of relay addresses and says so in its own spec.

## Impact

- `packages/playtest`: a per-game Content-Security-Policy in `serve.ts`; a two-page playtest.
- `packages/core`: a `multiplayer` field in `studio.json`; the relay list in `policy/`; the store page text.
- `templates/common/src/net.ts` (new) and guidance for the agent.
- `apps/studio`: the second-player preview, the notice about what leaves the computer, and the setting.
- New library: `trystero`, which would join the library list from `add-library-shelf`.
- New outside dependency for released games: public relays the studio does not run. If they go away, shipped multiplayer games stop connecting until the game is rebuilt with a new list.
- The spike itself changes no code in the studio.
