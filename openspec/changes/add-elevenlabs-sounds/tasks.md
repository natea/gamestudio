# Tasks

## 1. Check the service with a real key

- [x] 1.1 With the user's key, supplied by the user in the running demo and never printed: read the subscription, make one 1 s sound as `wav_44100` and one as MP3, and note credits before and after, whether WAV is allowed on the plan, and the error body for a bad key. Verify: results written into design.md's Open Questions and Risks. Needs the user's go-ahead, because it spends credits.

## 2. Provider

- [x] 2.1 Add `packages/render-elevenlabs` with a `RenderProvider` (`maker: "elevenlabs"`, `paid: true`): health from the subscription call, `submit` that records the job and starts one request, events, cancel, download, and the model name on each file. Add `"elevenlabs"` to `MakerId`. Verify: unit tests against a fake ElevenLabs server for a made sound, a refused key, the free plan, no credits, a missing permission and 429.
- [x] 2.2 Never resend by itself: a dropped connection, a timeout and a job still running at start-up become failed with the "may have charged" note. Verify: tests for each, counting requests at the fake server.
- [x] 2.3 WAV finishing in TypeScript: trim silence, peak to -3 dB, mono when over the size limit, no trimming for loops, and the MP3 fallback. Verify: tests with generated WAV files, and `core`'s `inspect` accepting the results.
- [x] 2.4 Request building: `duration_seconds` from the asset's limits, `loop` from the asset's purpose, and the description plus the sound rules as `text`. Verify: tests for a jump sound, an ambience and an over-long limit.

## 3. Policy and routing

- [x] 3.1 Add the ElevenLabs sound effects model to `packages/core/policy/models.json`, and make the wanted model for `sfx` follow the maker. Verify: policy tests that the ElevenLabs model is allowed and that an unlisted ElevenLabs model is blocked.
- [x] 3.2 Studio: `sounds` setting, key in the keychain, `setElevenLabs` / `removeElevenLabs` / `setSounds`, and `maker()` routing `sfx` by it. Verify: studio tests that a sound effect goes to ElevenLabs and music to WanGP, that a refused key is not saved, and that the agent's environment and the game folder hold no key.

## 4. Screens and docs

- [x] 4.1 ElevenLabs section in Settings with status, key field, the three statements, Remove key and the sound effects choice; API routes for it. Verify: browser test that connects against the fake server, approves a sound and hears it land in the game's assets, like `apps/studio/test/higgsfield.test.ts`.
- [x] 4.2 Assets screen wording for games whose sounds are paid and whose music still needs WanGP. Verify: browser test for the approval text with one sound and one music loop.
- [x] 4.3 `docs/install.md` and `docs/make-a-game.md`: how to connect ElevenLabs, what it costs, the free-plan and paid-plan rule and the no-sound-library rule. Verify: the steps work as written in the demo.

## 5. Whole-flow check

- [x] 5.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`, then make one real sound in the demo (port 4779; 4778 belongs to another branch) with the user's key and play it in a game. Verify: the sound plays, and credits left dropped by the amount noted in 1.1.

## 6. Free plan for games that are not sold

- [x] 6.1 Core: the game's intent on `RenderRequest`, `nonCommercial` on health and `limited` on a provider, a `blocked` entry for free-plan ElevenLabs sounds in `models.json`, and `modelsFor` choosing it for a limited maker. Verify: policy tests that a free-plan sound is allowed in a non-commercial game, blocked in a commercial one, and a release problem after the game is switched to commercial.
- [x] 6.2 Provider: the free plan is ready and marked non-commercial; `submit` refuses a commercial game's sound on it before sending; a free-plan file records `eleven_text_to_sound_v3:free`. Verify: tests against the fake server counting requests.
- [x] 6.3 Studio and screens: Settings says what the free plan is for, the Assets tab shows why a commercial game's sound is held, and the docs explain the rule. Verify: studio test that a non-commercial game gets its sound on the free plan, a commercial game sends nothing, and switching the game to commercial lists the sound as a release problem.
