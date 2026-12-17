# Tasks

## 1. Prove the asset pipeline (go or no-go)

- [x] 1.1 Set up WanGP at a pinned commit on a GPU machine with Deepy Prime ready; verify by generating one image and recording GPU, version and settings in `docs/render-host.md`
- [x] 1.2 Through Deepy Prime, make one game's asset set (2 sprites, 2 textures, 2 textured GLBs, 1 music loop, 4 sound effects, 1 voice line) using only allowed or conditional models; verify each opens in a Phaser or three.js page and record time, retries and models in `docs/spikes/assets.md`
- [x] 1.3 Give the same one-paragraph brief to a coding agent with the skills pack and to Deepy Prime's own app builder; verify both run in a browser and record a comparison in `docs/spikes/builders.md`
- [x] 1.4 Write a minimal WanGP plugin that runs a Deepy job and resumes it after a restart; verify the saved output settings name every model used, including texturing and cutout steps
- [x] 1.5 Write the go or no-go decision in `docs/spikes/decision.md`; verify it states whether the assets are good enough to ship and updates design.md if an assumption failed

## 2. Repository and project core

- [ ] 2.1 Scaffold the Bun workspace from the design layout with linting, type checks and CI; verify `bun test` and the type check pass in CI
- [x] 2.2 Implement project create, open and list with portable folders; verify a test copies a project elsewhere and builds it without the studio
- [x] 2.3 Implement the asset manifest schema and versioning; verify tests cover swap, revert and a malformed manifest
- [x] 2.4 Implement checkpoints and restore on git; verify a test restores code, assets and records while keeping later checkpoints
- [x] 2.5 Add Phaser and three.js templates that load assets by ID with placeholders; verify both build and pass a browser smoke test

## 3. Game building

- [x] 3.1 Pin and vendor the required skills with their license and notice; verify a test detects drift from the pinned commit
- [x] 3.2 Implement `AgentRunner` with a Claude Code adapter covering detection, streaming, stop and limits; verify tests use a fake CLI and one manual run uses the real one
- [x] 3.3 Implement the browser playtest for load, errors, input response and frame rate; verify it fails a broken fixture and passes a working one
- [x] 3.4 Join request, build, playtest, repair and checkpoint into one loop; verify an unfixable fixture ends on the last passing checkpoint
- [x] 3.5 Serve sandboxed previews on a separate origin; verify a hostile fixture cannot reach the studio, its storage or the render host

## 4. Render host and asset jobs

- [x] 4.1 Build `studio-bridge` with health, submit, events, cancel and download, keyed by job ID; verify a repeated submit returns the original job and a job survives a WanGP restart
- [x] 4.2 Define `RenderProvider` and implement `render-wangp`, plus a fake provider; verify both pass the same contract tests
- [x] 4.3 Implement host setup with version checks, the HTTPS rule and credentials in the system keychain; verify tests cover each not-ready state and a scan finds no credential in exports or logs
- [x] 4.4 Implement asset planning, approval and job states including disconnected; verify tests cover restart, lost response, cancel and host loss
- [x] 4.5 Implement file validation per asset type; verify fixtures cover missing transparency, oversized textures, broken GLBs and wrong audio length
- [x] 4.6 Implement style references, redo with notes, revert and user-supplied files; verify a swap changes no game code
- [x] 4.7 Record render time, GPU, models and outcome for each job; verify the project summary matches a fixture's totals

## 5. Licensing

- [ ] 5.1 Read the full license of each model in design.md and write `models.json` with class, conditions, link and review date; verify every entry has a source and a second person has reviewed it
- [x] 5.2 Implement provenance records and the policy check on finished assets; verify tests quarantine blocked, unclassified and unreported models, including a blocked texturing step
- [x] 5.3 Implement project intent, condition confirmations and re-checks; verify changing a project to commercial lists the assets to replace

## 6. Studio interface

- [x] 6.1 Build the chat and live preview screen; verify a browser test creates, changes and stops a game
- [x] 6.2 Build the asset screen for approval, progress, comparison, redo and quarantine reasons; verify a browser test runs it against the fake provider
- [x] 6.3 Build first-run setup and About, covering agent detection, optional host setup and the WanGP disclosure; verify a new user reaches a playable placeholder game without a host

## 7. Release

- [x] 7.1 Implement web export with the playtest and license gates; verify a blocked asset stops the export and a clean build runs offline from a static server
- [x] 7.2 Generate credits and the AI disclosure summary; verify output for a project that includes a model with a required notice
- [ ] 7.3 Implement itch.io upload through `butler` with confirmation; verify a draft page receives the build and a failed upload is reported as failed
- [x] 7.4 Package studio executables for macOS, Windows and Linux with install docs; verify each starts on a clean machine

## 8. End-to-end proof

- [ ] 8.1 Make one complete commercial-intent game in the studio with a real host; verify every asset is allowed or confirmed, and five people outside the project can play it
- [ ] 8.2 Publish that game to itch.io after the owner approves it; verify the live page plays and shows credits and AI disclosure
- [x] 8.3 Summarize GPU time and retries per asset type in `docs/render-costs.md`; verify the figures come from recorded jobs

## Workflow follow-up

- Ask WanGP's author about commercial terms for paid hosted rendering.
- If terms are agreed, propose `add-paid-rendering` using the figures from 8.3.
- Propose `add-steam-release` after the first itch.io release.
