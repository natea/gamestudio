# Tasks

## 1. Spike: the same assets, two makers

- [x] 1.1 Pick four real assets from existing games: a transparent character sprite, a tileable ground texture, one character in two poses, and a title screen with text. Make each with WanGP using the studio's current prompts. Verify: files and timings saved in the spike folder, listed in design.md.
- [x] 1.2 Make the same four with the Higgsfield CLI (`higgsfield generate cost`, then `create` with `--json`), trying two or three image models. Verify: files, model names, estimated and actual cost and time recorded for spike questions 1 and 2.
- [ ] 1.3 Repeat one asset through the REST API with an API key, and compare models, credits and output with the CLI. Verify: answer to question 3 in design.md.
- [x] 1.4 Read Higgsfield's terms and the terms of each candidate model, and list which allow selling a game with their output. Verify: a table for question 4 in design.md.
- [x] 1.5 Test background removal and one GLB model in a three.js scene. Verify: answers to questions 5 and 6.
- [x] 1.6 Price the full picture asset list of one existing game. Verify: answer to question 7.
- [x] 1.7 Write the go/no-go in design.md, with the side-by-side pictures, and put it to the user. Verify: the user's answer is recorded; stop here on no-go and archive the change as exploration only.

## 2. Higgsfield provider (only after a go)

- [x] 2.1 Add `packages/render-higgsfield` implementing `RenderProvider` over the way chosen in 1.3: health (sign-in, balance), submit with an idempotency key, poll, cancel, download, model names on each file. Verify: unit tests against a fake API or fake CLI.
- [x] 2.2 Handle 429 with `Retry-After`, `nsfw` and `failed` states, and expired outputs. Verify: tests for each.
- [ ] 2.3 Local cutout and resize for Higgsfield pictures, matching WanGP's finishing options. Verify: a transparent sprite test.

## 3. Routing, cost and policy

- [ ] 3.1 Route asset types to the chosen maker in core. Verify: test that a sprite goes to Higgsfield and a sound to WanGP.
- [ ] 3.2 Estimate before submitting, a per-game spending limit, and the actual charge in the cost record. Verify: tests for the estimate total and a refused submission over the limit.
- [ ] 3.3 Add reviewed Higgsfield models to `policy/models.json`. Verify: policy test that an unlisted model is blocked.
- [ ] 3.4 Keep credentials out of agent runs and game folders. Verify: test that the agent's environment has no Higgsfield variable.

## 4. Studio screens and docs

- [ ] 4.1 Asset maker section in Settings: choice per kind, sign-in status, balance, spending limit, privacy note. Verify: UI test.
- [ ] 4.2 Higgsfield as a first-run option without WanGP. Verify: UI test that setup completes with Higgsfield only.
- [ ] 4.3 Price on the approval button and dollars in the cost table; refusal messages with "Make again with WanGP". Verify: UI tests.
- [ ] 4.4 install.md "Asset maker" section and make-a-game.md notes. Verify: follow the docs on a clean user account.
