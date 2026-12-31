# Design

## Context

See proposal.md for why. What shapes the approach:

- The preview and the playtest serve a game with `default-src 'none'`, `connect-src 'self' <own> data: blob:` and, in the studio, `sandbox allow-scripts allow-pointer-lock`. A comment in `serve.ts` already notes that browsers have no working switch for WebRTC, so a page can send packets even now; what it can't do is open a WebSocket to a relay.
- A sandboxed page without `allow-same-origin` has an opaque origin. Trystero uses WebCrypto and WebSockets. Whether both work in that origin is not known and is the spike's first question.
- `window.__studio.state()` and `window.__studio.keys` are how the playtest knows a game responds.
- Released games run inside itch.io's game frame. Whether that frame allows WebSockets and WebRTC is not known and is a spike question.
- Trystero 0.27.1, from its readme and `docs/signaling.md` on 2026-12-30: `joinRoom` from the main package uses public Nostr relays, five at a time by default. Other packages use public MQTT brokers, public WebTorrent trackers, a Supabase or Firebase project, or a small self-hosted WebSocket relay. Relays see hashed room topics and encrypted handshakes. A room password adds a key the relays never see. Players behind strict firewalls need a TURN server, which Trystero can be given but does not supply. The client adds about 46 KB compressed.
- Two players connected by WebRTC can each see the other's network address. That is how WebRTC works and no library changes it.

## Goals / Non-Goals

**Goals:**

- Answer, with numbers, whether two friends on ordinary home and mobile networks can connect reliably with no server of the studio's.
- Find the smallest opening in the preview's isolation that makes it work, and prove nothing else got through.
- Find a networking pattern the coding agent gets right on the first try.

**Non-Goals:**

- Fair play between strangers. The host's browser is trusted.
- Fast-twitch games across continents. No rollback, no lag compensation.
- Running or paying for relays or TURN servers.

## Decisions

These are the starting position for the spike. Each may change with its findings.

1. **Host owns the state.** The player who makes the room runs the game as today. Guests send their inputs; the host sends back snapshots of the state at a fixed rate, 15 per second to start. A turn-based game sends one message per move. Alternative: every player simulates and they stay in step. Rejected for now: it needs a game with no randomness or timing differences, which the agent can't be relied on to keep.

2. **One studio-written `src/net.ts` hides Trystero.** `host()` returns an invite link with the room code after `#`. `join()` reads the code from the link. `send(kind, data)`, `on(kind, handler)`, `players()`, `onLeave(handler)`. The app id is `gamestudio/<game id>` and the room code is 6 random letters, used as the room password as well, so only people with the link can read the handshake. Games never import Trystero themselves. This keeps the option of changing the relay strategy in one place.

3. **The opening is a fixed list of relays, per marked game.** `studio.json` gets `multiplayer: true`. For such a game, `serve.ts` adds the relay addresses from a reviewed list in `packages/core/policy/` to `connect-src`, and nothing else. `net.ts` passes the same list to Trystero so it never tries a relay that is not allowed. A game that is not marked gets today's policy, byte for byte.

4. **The agent can't mark a game.** `studio.json` is a protected file. The user turns multiplayer on in the studio when the request needs it, and sees the notice from decision 7 then.

5. **Two-page playtest.** For a marked game the playtest opens two pages. Page one calls `window.__studio.host()` and reads the invite link from the state; page two opens that link. It waits for both states to report two players, presses each key in the guest and expects a change in the host's state, then the reverse. It then closes the guest and expects the host to report one player and keep running. When the playtest has no internet, it uses a relay started on this computer for the test (Trystero's `ws-relay` strategy), so tests do not depend on public servers.

6. **Playable alone.** `net.ts` starts in a solo state. The game must run with one player, with a bot or an empty seat, until someone joins. The single-page playtest still runs first and must pass.

7. **Say what leaves the computer.** Turning multiplayer on shows: the game will contact the listed relays; each player's network address is visible to the other players and the relays; nothing about the studio or the user's files is sent. The game's own invite screen says the same about addresses in one line. The store page gets "2 players, needs internet".

8. **No TURN server.** If two players can't connect directly, `net.ts` gives up after 15 seconds and says so plainly, with the suggestion to try another network. The spike measures how often this happens.

## The spike

Run by hand, outside the studio's code, in at most three working days:

1. Opaque origin: does `joinRoom` work inside `sandbox allow-scripts` on `127.0.0.1`, with `connect-src` limited to five relays? If not, what is the smallest change: `allow-same-origin` on a separate port, or a different relay strategy?
2. Connection rate: 20 attempts each for home Wi-Fi to home Wi-Fi, home Wi-Fi to phone hotspot, and hotspot to hotspot on different carriers. Record success and time to connect.
3. itch.io: upload both spike games as drafts and repeat ten attempts from itch.io's frame, on a laptop and a phone.
4. Relays: which public relays answered over a week of daily checks, and how many are needed to connect.
5. The agent: with a draft of `net.ts` and a one-page guide, ask one real agent for a two-player tic-tac-toe and a two-player co-op collect game. Do they work on the first try?
6. Feel: at 15 snapshots per second, is the co-op game playable for the guest across two networks?

**Go** needs all of: the sandbox works with a fixed relay list and nothing else gets out; at least 18 of 20 connections succeed on the first two network pairs, in under 10 seconds; it works from itch.io's frame; the agent's turn-based game works on the first try. **No-go** on any miss, with the findings kept here. A middle outcome, turn-based games only, is allowed if only the feel test fails.

## Risks / Trade-offs

- [Public relays disappear or block the app] → The list is reviewed data, not code. `net.ts` uses several at once. Shipped games would need a rebuild to get a new list; the spike's week of checks says how fragile this is.
- [The opening is abused to send data out] → Only the user can mark a game. The allowed addresses are relays that carry encrypted handshakes. The existing comment in `serve.ts` stands: a game has no studio data to send.
- [Players' addresses are exposed to each other] → Told to the user and the players. Invite links are for friends, and there is no matchmaking.
- [Hotspot to hotspot often fails without TURN] → Measured in the spike, reported honestly in the game, and a reason for no-go if the common pairs fail too.
- [A host who leaves ends the game] → Accepted for two to four friends. The guests see "The host left".

## Open Questions

All six spike questions above. Also: whether Spellchess, a finished turn-based game, should be the first real game to get a second player if the answer is go.
