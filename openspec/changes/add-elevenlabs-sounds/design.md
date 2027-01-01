# Design

## Context

See proposal.md for why. What shapes the approach, as found on the `higgsfield` branch:

- Assets reach a game through `RenderProvider` (`packages/core/src/render.ts`): `health`, `submit`, events, `cancel`, `download`. A provider can declare `maker` and `paid`. `MakerId` is `"wangp" | "higgsfield"`.
- `apps/studio/src/studio.ts` picks a provider per asset type in `maker()`. Today only pictures can leave WanGP (`settings.pictures`). Paid providers are never auto-made (`project.ts` checks `maker.paid`).
- The Higgsfield key lives in the keychain under one name and is checked with a free request (`setHiggsfield`, `HiggsfieldForm`).
- Sound effects are asked for in `core/src/prompts.ts` (`ASK.sfx`, about 2 s, `FINISH.sfx` = trim, peak -3 dB, `.ogg`) and checked in `core/src/inspect.ts` (ogg, wav or mp3; 0.15 to 10 s; 2 MB). WanGP's bridge does the trimming on the render host with `ffmpeg`. The studio's own computer is not required to have `ffmpeg`.
- `core/src/policy.ts` asks for `stable-audio-3` for `sfx`, and `policy/models.json` matches model names found on each file.

ElevenLabs, from its docs on 2026-12-30:

- `POST https://api.elevenlabs.io/v1/sound-generation`, header `xi-api-key`. Body: `text`, `duration_seconds` (0.5 to 30, optional), `loop`, `prompt_influence` (0 to 1, default 0.3), `model_id` (`eleven_text_to_sound_v3`; v2 is removed on 2027-03-01). Query: `output_format` (MP3 and `wav_8000` to `wav_48000`). The answer is the audio file itself. There is no job id, no status call and no idempotency key.
- `GET /v1/user/subscription` is free and returns `tier`, `status` (`free`, `active`, `trialing`, ...), `character_count` and `character_limit` (credits used and allowed).
- Keys can be limited to some endpoints, to a credit quota and to IP addresses.
- Sound Effects terms (ElevenCreative Terms, Exhibit 4, updated 2026-12-18): output may be used in games on a plan that permits commercial use, only combined with other material, never as standalone files or a sound library. The free plan has no commercial licence.

## Goals / Non-Goals

**Goals:**

- A user with only an ElevenLabs key (and optionally a Higgsfield key) gets sound effects in their game.
- The same safety as Higgsfield: key in the keychain, approval before spending, model on the reviewed list.
- No new program to install on the studio's computer.

**Non-Goals:**

- Music and voices at ElevenLabs.
- Prices in dollars, a spending limit, or the charge per sound in the cost table. The studio shows credits left, which the API does report.
- Changing how WanGP makes sounds.

## Decisions

1. **A new package, `packages/render-elevenlabs`, implementing `RenderProvider` with `maker: "elevenlabs"` and `paid: true`.** Same shape as `render-higgsfield/src/api.ts`, so `asset-service` needs no new concept. Alternative: put it in `render-higgsfield`. Rejected: different service, key and terms.

2. **The call is synchronous, so the provider keeps its own job record.** `submit` writes `{id, state: "running", started}` to the provider's folder (mode 700, no key in it), starts the request, and returns. When the file arrives it is finished, saved next to the record, and the record becomes `done`. Events and `download` read the record. Alternative: hold the request open inside `submit`. Rejected: `submit` must return quickly and survive a page reload.

3. **Never resend by itself.** ElevenLabs has no idempotency key, so a resend can charge twice. A record still `running` at start-up, a dropped connection, or a timeout becomes `failed` with "ElevenLabs may have charged for this", and only the user's "Make again" sends a new request. 401, 402-style credit refusals, 422 and 429 are certain non-charges and say so. This differs from Higgsfield, where retries are safe.

4. **Ask for WAV and finish it in TypeScript.** Request `output_format=wav_44100`. Trim leading and trailing silence, scale the peak to -3 dB, write 16-bit PCM WAV. A 10 s stereo clip is 1.8 MB, inside the 2 MB limit; mono halves it, and the provider mixes to mono when the file would be too large. `inspect.ts` already reads WAV length. Alternatives: `ffmpeg` to OGG (smaller files, but a program the user would have to install), or MP3 from ElevenLabs untouched (no trimming, and MP3 padding makes loops click). If ElevenLabs refuses WAV for the plan, fall back to `mp3_44100_128` untrimmed and say so on the asset.

5. **Length and loops come from the asset.** `duration_seconds` is the asset's `maxSeconds` capped to the same "about 2 s" rule as today, within 0.5 to 30. `loop: true` when the asset's purpose or description says it loops or is an ambience; then the ends are not trimmed and the length may go to the asset's maximum. `text` is the asset's description plus the existing rule text ("only this sound, close up, no music, voice or background noise"), not WanGP's tool instructions.

6. **Health is the subscription call.** `ready` needs a 200, a `status` of `active`, `trialing` or the free plan's `free`, and credits left. The free plan is ready with a `nonCommercial` mark (see decision 9). A 401 gives ElevenLabs' own reason. A key without the sound effects permission cannot be told apart for free, so the first refused generation (ElevenLabs answers with a missing-permission error) sets the provider not ready with that message. Health also returns plan name and credits left for Settings.

7. **One setting, `sounds?: "elevenlabs"`, beside `pictures`.** `maker()` becomes: pictures by `settings.pictures`, `sfx` by `settings.sounds`, everything else WanGP, and a job stays with the maker that has it. Connecting a key sets `sounds` to ElevenLabs, as connecting Higgsfield sets `pictures`. Alternative: a general per-type table. Rejected for now: two makers do not need it, and `explore-higgsfield-assets` task 3.1 owns that design.

8. **Policy entry and wanted model.** Add `elevenlabs-sound-effects-v3` to `policy/models.json`, class `allowed`, matching `eleven_text_to_sound_v3`, with the terms summary and review date 2026-12-30. The provider reports that model name on each file. `modelsFor("sfx")` returns the ElevenLabs model when ElevenLabs is the maker, so the release check and the job agree.

9. **Settings screen copies the Higgsfield form.** Section "ElevenLabs": status line, key field, the three statements from the spec, Connect / Save and check / Remove key, and the "Sound effects" choice (WanGP or ElevenLabs) once connected. Route `POST /api/elevenlabs` and `/api/elevenlabs/remove`.

9. **The free plan is for games marked non-commercial (added 2026-12-31, the user's decision).** ElevenLabs' Terms of Use 1(c) let free users use the service "for non-commercial purposes" only, and Exhibit 4 allows commercial use "only where your plan permits". The studio already knows each game's intent, so:
   - The provider's health carries `nonCommercial: true` on the free plan, and the provider says it is `limited`.
   - `RenderRequest` carries the game's `intent`. `submit` refuses a free-plan request whose intent is not `non-commercial`, before anything is sent, so the rule holds even if a caller skips the policy check.
   - A free-plan file records the model as `eleven_text_to_sound_v3:free`. The reviewed list has a second entry for that name with class `blocked`, so the existing policy code does the rest: nothing to check in a non-commercial game, a release problem when the game turns commercial, and a blocked asset on the Assets tab while a commercial game's sounds would come from the free plan.
   - Only the plan at the time of making counts. Upgrading later does not clear an old free-plan sound; it is made again.
   - ElevenLabs does not define "commercial". The docs say a free game that earns money another way (ads, donations, a paid version) may count, and that the user decides.

## Risks / Trade-offs

- [A dropped connection may hide a charge] → Never resend automatically; the failure message says a charge is possible; credits left are shown in Settings so the user can check.
- [Price per sound is not in the API reference] → Show credits left before and after, not a price. Measured in task 1.1 on 2026-12-31: a 1 s sound answered with the header `character-cost: 10`, as WAV and as MP3.
- [Credits left lag behind] → Found in task 1.1: `GET /v1/user/subscription` still reported the same `character_count` (6252 of 10000) straight after each of the two sounds and again about a minute later. The credits left in Settings can therefore be behind what was just spent. The `character-cost` header on each answer is the prompt figure; the studio does not record it yet.
- [WAV may need a higher plan] → MP3 fallback in decision 4. Checked in task 1.1: `wav_44100` is allowed on the free plan, and came as 16-bit stereo PCM at 44.1 kHz with a `LIST` chunk before the audio, which the finishing code and `inspect` both read. The real file passed trimming (1.00 s to 0.78 s) and the studio's checks for a sound effect. The fallback has not met a real refusal, so its match on the refusal's wording is still a guess.
- [Free-plan detection relies on `status` and `tier`] → Either one saying `free` marks the plan non-commercial. Any unknown status is not ready with the status shown, never treated as paid.
- [A paid plan ends between a sound's approval and its sending] → The plan is read when the sound is accepted, a moment before it is sent. A sound still waiting behind others, or waiting when the studio closed, is sent on that earlier reading and recorded as paid. Not guarded: the window is seconds, and a second plan check per sound would be needed.
- [ElevenLabs refuses a burst of plan checks with 429] → Seen on 2026-12-31 when the user approved ten sounds at once on the free plan: eight were made, two failed at the plan check before being sent, and Settings showed the 429 as "not ready". Now a plan reading serves for 15 seconds, readings under way are shared, the credits left are read once after the last sound of a batch, and a 429 or 5xx from the plan check counts as "could not reach": the sound waits and is offered again, ElevenLabs is left alone for 20 seconds, and the plan last read stays on screen.
- [A user marks a game non-commercial to use the free plan, then sells it] → The free-plan mark stays on each file, and the release check blocks a commercial release until the sound is made again on a paid plan.
- [Terms change] → The policy entry carries its review date and link, like every other model.
- [Players can extract sound files from a web build] → The terms forbid offering clips as standalone files; a game's bundled assets are "combined with other material". Noted in the policy entry's terms text; not legal advice.

## Open Questions

- Answered by task 1.1 (2026-12-31, the user's key, free plan): one 1 s sound costs 10 credits by the `character-cost` header. A wrong key gets 401 with `{"detail":{"type":"authentication_error","code":"unauthorized","message":"Invalid API key","status":"invalid_api_key","request_id":"..."}}`, from the subscription call and from sound generation alike, which is the shape the provider reads. The free plan reports `tier: "free"` and `status: "free"`.
- Seen later the same day: the credits left had dropped by 20 (3,748 to 3,728) when the studio was restarted about an hour after the two test sounds, which matches 10 credits each. So the count is right but can lag by minutes.
- Answered by task 5.1 (2026-12-31, free plan, a game set to never sell): one sound asked for at 2 s, sent once through the studio on port 4779, took 20 credits (3,728 to 3,708), read about two minutes after it arrived. With the 10 credits for 1 s in task 1.1, cost follows the length asked for, at about 10 credits a second. The file came back trimmed to 0.95 s and the game's preview loaded and decoded it.
- Still open: the real answers for too few credits and for a missing permission, and the `status` of a paid plan. None could be seen on a free plan with credits left.
- Should the studio record `character-cost` per sound and show it, now that credits left are known to lag?
- Whether the Higgsfield work's planned "Asset maker" table should absorb this choice later.
