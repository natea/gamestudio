# Tasks

## 1. Spike, outside the studio's code

- [ ] 1.1 Opaque origin: serve a 30-line Trystero 0.27.1 page with the preview's exact headers plus five relay addresses in `connect-src`. Verify: design.md records whether two such pages connect, and the smallest header change if they do not.
- [ ] 1.2 Write a draft `net.ts` and, by hand, a two-player tic-tac-toe and a two-player collect game on the three.js or Phaser template. Verify: both play between two tabs on one computer.
- [ ] 1.3 Connection rate: 20 attempts for each of the three network pairs in design.md. Verify: a table of successes and seconds to connect is in design.md. Needs the user, a second device and a phone hotspot.
- [ ] 1.4 itch.io: upload both games as drafts and try ten connections from itch.io's frame on a laptop and a phone. Verify: results in design.md. Needs the user's itch.io account and go-ahead, because it uploads.
- [ ] 1.5 Relays: a script that checks each default relay once a day for a week. Verify: the table of answers is in design.md.
- [ ] 1.6 Agent: with the draft `net.ts` and a one-page guide, ask one real agent for each of the two games. Verify: whether each worked on the first try is in design.md. Needs the user's go-ahead, because it uses their agent account.
- [ ] 1.7 Decide go, turn-based only, or no-go against the bar in design.md, and write the decision at the top of design.md. Verify: the user has confirmed it. Stop here on no-go.

## 2. Isolation, if go

- [ ] 2.1 `multiplayer` in `studio.json`, set only from the studio, with the notice and confirmation. Verify: tests that the agent's change to it is undone and that the notice lists the relays.
- [ ] 2.2 Reviewed relay list in `packages/core/policy/`; `serve.ts` adds it to `connect-src` for marked games only. Verify: tests that an unmarked game's headers are unchanged byte for byte, and that a marked game can reach a listed address and no other.

## 3. Game side, if go

- [ ] 3.1 `templates/common/src/net.ts` with `host`, `join`, `send`, `on`, `players`, `onLeave`, the 15-second give-up and the solo state; `trystero` at an exact version. Verify: browser tests with two pages and a relay on this computer.
- [ ] 3.2 A studio-written multiplayer guide for the agent: host owns the state, inputs up and snapshots down, turn-based first, the invite screen and its address note, playable alone. Verify: the guide is installed for every agent.

## 4. Preview and playtest, if go

- [ ] 4.1 Two-page playtest from design decision 5, after the single-page pass, with a relay on this computer when offline. Verify: tests with fixture games for a working pair, input that never arrives, and a host that stops when the guest leaves.
- [ ] 4.2 "Second player" in the preview: a second frame joined through the invite link. Verify: a browser test that a move in one frame shows in the other.

## 5. Store page and docs, if go

- [ ] 5.1 Store page text and tags for player count and internet. Verify: tests in `packages/itch-page` and `apps/studio/src/store-page.ts` style.
- [ ] 5.2 `docs/make-a-game.md`: making a game for two, what leaves the computer, and what to do when friends can't connect. Verify: the steps work as written.

## 6. Whole-flow check, if go

- [ ] 6.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`. With one real agent, make a two-player game, export it and play it from two networks. Verify: both players connect and finish a round.
