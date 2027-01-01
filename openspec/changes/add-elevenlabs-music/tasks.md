# Tasks

## 1. Check the service with a real key

- [ ] 1.1 With the user's key on a paid plan, never printed: make one 30 s instrumental track as `mp3_44100_128` with `music_v2` and one with `music_v2_5`, and note credits before and after, the time each took, the files' real length and format, and whether each loops without a gap in a browser. With a free plan's key, note the error body for music. Verify: results written into design.md, and decision 2 and 3 settled. Needs the user's go-ahead, because it spends credits, and a paid plan.

## 2. Provider

- [x] 2.1 `ElevenLabsProvider` accepts `music`: the kept record holds the endpoint and body, the request has its own 10 minute limit, the file is kept as MP3 without trimming, and the model name is on each file. Verify: unit tests against the fake server for a made track, a refused key, too few credits and 429, with `inspect` and the music limits accepting the result.
- [x] 2.2 Never resend music by itself: a dropped connection, a timeout and a job running at start-up become failed with the "may have charged" note. Verify: tests for each, counting requests at the fake server.
- [x] 2.3 Request building: `music_length_ms` from the asset, `force_instrumental`, the named model and the loop line. Verify: tests for the usual 30 s, an asset with a shorter limit and lengths outside what ElevenLabs takes.
- [x] 2.4 Health says whether the plan can make music, and `submit` refuses music on a plan that cannot, before sending. Verify: tests for the free plan and a paid plan, counting requests.

## 3. Policy and routing

- [x] 3.1 Add `elevenlabs-music` to `packages/core/policy/models.json` as `conditional` with the two Indie Game conditions, and make the wanted model for `music` follow the maker. Verify: policy tests that it needs nothing in a non-commercial game, is blocked in a commercial one until both conditions are confirmed, and that an unlisted music model is blocked.
- [x] 3.2 Studio: `music` setting, `setMusic`, and `maker()` routing `music` by it; the choice falls back to WanGP when the key is removed or the plan cannot make music. Verify: studio tests that music goes to ElevenLabs and voices stay with WanGP, and that a free plan cannot be chosen.

## 4. Screens and docs

- [x] 4.1 Settings: the "Music is made by" choice, the music statements, and the free plan's reason. Verify: browser test against the fake server on a paid and a free plan.
- [x] 4.2 Assets tab: the music line with tracks and seconds, and the two conditions on a commercial game's track with "This is true". Verify: browser test that approves a track after confirming both, and finds it in the game's assets.
- [ ] 4.3 `docs/install.md` and `docs/make-a-game.md`: music at ElevenLabs, the paid plan, the Indie Game limits, loops and cost. Verify: the steps work as written in the demo.

## 5. Whole-flow check

- [ ] 5.1 Run tests for the touched packages, `bun run typecheck` and `bun run lint`, then make one real track in the demo with the user's paid key and play it in a game. Verify: the track plays and loops, and credits left dropped by the amount noted in 1.1.
