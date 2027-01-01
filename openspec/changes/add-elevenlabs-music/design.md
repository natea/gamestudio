# Design

## Context

See proposal.md for why. What exists after `add-elevenlabs-sounds`:

- `ElevenLabsProvider` (`packages/render-elevenlabs`) makes `sfx` only: one request per approved job, a record on disk before it leaves, uncertain outcomes become failed with "may have charged", one job at a time, plan readings shared and reused for 15 seconds.
- Health reads `GET /v1/user/subscription` and marks the free plan `nonCommercial`. The studio routes `sfx` by `settings.sounds`.
- Policy: `modelsFor(type, project, maker)` picks the wanted model per maker, and `conditional` entries carry conditions the user confirms per game (Stable Audio does this today).

What was read on 2026-12-31 (Music Terms and Terms of Use, both updated 2026-10-09, and the API docs):

- `POST /v1/music` takes `prompt`, `music_length_ms` (3,000 to 600,000), `model_id` (`music_v1`, `music_v2`, `music_v2_5`), `force_instrumental`, and `output_format` as a query (MP3, PCM, Opus and others). The answer is the audio itself. There is no loop option.
- `music_v1` is the default and is removed on 2027-01-31.
- Exhibit A of the Music Terms: the free plan has no API access and no downloads. Starter and up have API access. Media rights on every plan but Enterprise Music exclude "Studio Games". A Studio Game is a game "commercialized by sale, advertising, or any other form of monetization" that is not an "Indie Game" (game revenue under $500,000 since release, developer's game revenue under $1,000,000 in the last financial year). Section 4.7 gives 60 days to change plan once a game stops qualifying. Section 4.2 bars music libraries. Attribution is required on the free plan only.
- Not found: what a track costs in credits, and what the API answers to a free plan's key.

## Goals / Non-Goals

**Goals:**
- One more asset type at the provider that already holds the key, with the same no-double-charge guarantees.
- The Indie Game limits enforced with the existing condition mechanism, not new policy code.

**Non-Goals:**
- A seamless loop guarantee. ElevenLabs has no loop option for music, and the studio does not edit the ends.
- Tracking a game's revenue or the 60 day rule. The user confirms the conditions; the studio records the date.
- Free-plan music by another route (the web app's player). The terms give the free plan no downloads.

## Decisions

1. **Same provider, second request shape.** `ElevenLabsProvider.submit` accepts `music` as well as `sfx`, and the kept record stores which endpoint and body to send. Alternative: a second provider class. Rejected: the key, the queue, the plan reading and the never-resend code would be duplicated, and one queue across both types is what keeps a refusal for credits from sending more.

2. **Name the model, never use the default.** `model_id` is always sent. Built with `music_v2` until task 1.1 compares it with `music_v2_5` on a real answer; `music_v1` is not used because it is removed in a month. The reviewed list matches the chosen name only, so a model ElevenLabs adds later is blocked until reviewed.

3. **MP3, untrimmed.** Ask for `mp3_44100_128`. A minute is about 1 MB, well inside the 12 MB music limit, where 16-bit WAV would be about 10 MB a minute. The file is kept as ElevenLabs made it: no trim, because trimming shortens a loop, and no peak change, because the studio has no MP3 encoder. Alternative: PCM, finished and wrapped as WAV here. Kept as the fallback if MP3's short silence at the start makes loops audibly gap in task 1.1.

4. **Length from the asset.** `music_length_ms` is 30 seconds, or the asset's `maxSeconds` when that is shorter, which is what WanGP is asked for today (assets have a longest length, not a wanted one). It is clamped to ElevenLabs' 3 to 600 seconds. A wanted length per asset would be a separate change for every maker. `force_instrumental` is always true. The description is sent as the prompt with one fixed line asking for a loop that can repeat without a clear start or end.

5. **A longer wait.** The request's time limit is 10 minutes for music, against 3 for a sound effect. The never-resend rule is unchanged: a timeout is failed with "may have charged".

6. **Plan gating in health.** Health gets `music: boolean`: true when the plan is paid (`active` or `trialing`, not the free tier). `setMusic("elevenlabs")` needs it, `maker()` routes `music` by `settings.music`, and `submit` refuses a music request on a plan without it before sending. If task 1.1 shows a paid tier without music, the check becomes a list of tiers.

7. **Policy entry `elevenlabs-music`, class `conditional`.** Two conditions, `game-revenue` and `developer-revenue`, with the terms summary naming the 60 day rule, the music library ban and Enterprise Music. `evaluateModels` already skips conditions for a non-commercial game and blocks a commercial one until both are confirmed, on the Assets tab and at release. `WANTED_AT.elevenlabs.music` points at it.

8. **Approval wording.** The Assets summary adds a music line: tracks and total seconds. Credits are not shown, because the cost is unknown until task 1.1 and ElevenLabs can change it.

## Risks / Trade-offs

- [A loop that does not loop cleanly] → Stated in the docs and in Settings. The user can make it again, or use their own file. PCM fallback in decision 3.
- [Cost surprises: music may cost hundreds of credits a track] → Approval shows seconds, Settings shows credits left, and task 1.1 measures a real track before anything else is built on guesses.
- [The user's game outgrows the Indie Game limits] → The confirmation is dated and the terms summary names the 60 day rule. The studio cannot know revenue.
- [The marketing page says music is cleared for gaming, the terms carve out Studio Games] → The studio follows the terms, and the policy entry links them.
- [Built without a paid plan] → Tasks 2 to 4 run against a fake server. Task 1.1 and the final check stay open until the user has a paid plan, and nothing is marked verified before.

## Open Questions

- What a track costs per second, and whether `music_v2_5` costs more than `music_v2`. Answered by task 1.1.
- What the API answers to a free plan's key for music, so the message can quote it. Can be read for free with the current key in task 1.1.
