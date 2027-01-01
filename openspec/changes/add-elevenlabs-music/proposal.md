# Proposal

## Why

With `add-elevenlabs-sounds`, a user without a graphics card gets pictures from Higgsfield and sound effects from ElevenLabs, but music still needs WanGP, so their games have no background music. ElevenLabs' Music API makes an instrumental track from a description in one call, with the key the user has already connected.

## What Changes

- The studio can make a game's **music** at ElevenLabs, with the same key as sound effects. Settings gets a second choice, "Music is made by", next to the one for sound effects.
- Music needs a **paid ElevenLabs plan**. The free plan has no Music API access and no music downloads, so on a free plan the choice is not offered and Settings says why.
- Every track waits for the user's approval, and the approval line says how many tracks and how many seconds of music will be made, because music costs far more credits than a sound effect.
- A new entry in the reviewed model list covers Eleven Music with the terms that matter (Music Terms, updated 2026-10-09): music may go in a game that earns nothing; in a game that earns money only while it is an "Indie Game" (under US$500,000 revenue for the game, and under US$1,000,000 a year across all the developer's games). The user confirms those two conditions before a game they sell can use the music, the same way Stable Audio's conditions are confirmed today.
- The never-resend rule, the "may have charged" note, and the "what leaves your computer" statements apply to music as they do to sound effects.
- Not included: songs with vocals, composition plans, releasing tracks to music streaming services, voices, the Enterprise Music plan for larger games, and a spending limit.

Depends on `add-elevenlabs-sounds`, which is built and not yet merged.

## Capabilities

### New Capabilities
- `cloud-music-maker`: making a game's music at a paid cloud service with the user's own key: who makes music, what plan and licence conditions it needs, approval before spending, and what a finished track must be to fit a game.

### Modified Capabilities

None. `cloud-sound-maker` is not changed: its key, keychain and never-resend requirements are reused as they are.

## Impact

- `packages/render-elevenlabs`: the provider also takes `music` assets, with a second request shape (`POST /v1/music`).
- `packages/core`: a policy entry for Eleven Music, the wanted model for `music` following the maker, and the provider's health saying whether the plan can make music.
- `apps/studio`: a `music` setting, routing of `music` assets, the Settings choice, Assets wording, and docs.
- Costs the user's ElevenLabs credits. The real check needs a paid plan, which the user does not have yet.
