# Tasks

## 1. Check the service with a real key

- [ ] 1.1 With the user's key, supplied by the user in the running demo and never printed: read the subscription, make one 1 s sound as `wav_44100` and one as MP3, and note credits before and after, whether WAV is allowed on the plan, and the error body for a bad key. Verify: results written into design.md's Open Questions and Risks. Needs the user's go-ahead, because it spends credits.

## 2. Provider

- [ ] 2.1 Add `packages/render-elevenlabs` with a `RenderProvider` (`maker: "elevenlabs"`, `paid: true`): health from the subscription call, `submit` that records the job and starts one request, events, cancel, download, and the model name on each file. Add `"elevenlabs"` to `MakerId`. Verify: unit tests against a fake ElevenLabs server for a made sound, a refused key, the free plan, no credits, a missing permission and 429.
- [ ] 2.2 Never resend by itself: a dropped connection, a timeout and a job still running at start-up become failed with the "may have charged" note. Verify: tests for each, counting requests at the fake server.
- [ ] 2.3 WAV finishing in TypeScript: trim silence, peak to -3 dB, mono when over the size limit, no trimming for loops, and the MP3 fallback. Verify: tests with generated WAV files, and `core`'s `inspect` accepting the results.
- [ ] 2.4 Request building: `duration_seconds` from the asset's limits, `loop` from the asset's purpose, and the description plus the sound rules as `text`. Verify: tests for a jump sound, an ambience and an over-long limit.

## 3. Policy and routing

- [ ] 3.1 Add the ElevenLabs sound effects model to `packages/core/policy/models.json`, and make the wanted model for `sfx` follow the maker. Verify: policy tests that the ElevenLabs model is allowed and that an unlisted ElevenLabs model is blocked.
- [ ] 3.2 Studio: `sounds` setting, key in the keychain, `setElevenLabs` / `removeElevenLabs` / `setSounds`, and `maker()` routing `sfx` by it. Verify: studio tests that a sound effect goes to ElevenLabs and music to WanGP, that a refused key is not saved, and that the agent's environment and the game folder hold no key.

## 4. Screens and docs

- [ ] 4.1 ElevenLabs section in Settings with status, key field, the three statements, Remove key and the sound effects choice; API routes for it. Verify: browser test that connects against the fake server, approves a sound and hears it land in the game's assets, like `apps/studio/test/higgsfield.test.ts`.
- [ ] 4.2 Assets screen wording for games whose sounds are paid and whose music still needs WanGP. Verify: browser test for the approval text with one sound and one music loop.
- [ ] 4.3 `docs/install.md` and `docs/make-a-game.md`: how to connect ElevenLabs, what it costs, the paid-plan rule and the no-sound-library rule. Verify: the steps work as written in the demo.

## 5. Whole-flow check

- [ ] 5.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`, then make one real sound in the demo on port 4778 with the user's key and play it in a game. Verify: the sound plays, and credits left dropped by the amount noted in 1.1.
