# Proposal

## Why

A user without a graphics card can now make pictures with their own Higgsfield key, but sound effects still need WanGP, so their games stay silent. Higgsfield's API has picture and video models only; sound comes only as a video's soundtrack. ElevenLabs makes a sound effect from a description in one API call, and its Sound Effects terms name games as a permitted use on a paid plan.

## What Changes

- Settings gets an **ElevenLabs** section next to Higgsfield. The user pastes their own ElevenLabs API key, the studio checks it for free, and keeps it in the system keychain.
- With a key connected, the user chooses who makes sound effects: **WanGP** or **ElevenLabs**. Music, voice, 3D models and pictures are not affected.
- Sound effects made at ElevenLabs cost the user's ElevenLabs credits, so they always wait for the user's approval, even when "Ask before making" is off.
- With a key on ElevenLabs' free plan, which has no commercial licence, the studio makes sounds only for games marked non-commercial. A game marked commercial needs a paid plan, and a free-plan sound blocks its release.
- A new entry in the reviewed model list covers ElevenLabs sound effects, with the terms that matter: paid plan needed, and clips only inside a game, never as a standalone file or sound library.
- Ambient sounds that must repeat are asked for as loops.
- Not included: ElevenLabs music (the Eleven Music terms appear to bar commercial video games), voices, a spending limit, and the price in dollars.

## Capabilities

### New Capabilities

- `cloud-sound-maker`: making a game's sound effects at a paid cloud service with the user's own key, including connecting the key, choosing the maker, approval before spending, licence checks and what leaves the computer.

### Modified Capabilities

None. `openspec/specs/` is empty, and the Higgsfield capability `cloud-asset-maker` is still an unarchived change that covers pictures and 3D only.

## Impact

- New package `packages/render-elevenlabs`, a `RenderProvider` like `packages/render-higgsfield/src/api.ts`.
- `packages/core`: `MakerId` gains `"elevenlabs"`; `policy/models.json` gains one entry; the wanted models for `sfx` depend on the maker.
- `apps/studio`: settings (`home.ts`), routing and the key (`studio.ts`), the API route (`server.ts`), the Settings form (`ui/setup.tsx`), and the Assets screen's wording about who makes what.
- Outside services: `api.elevenlabs.io`. Descriptions of sounds leave the computer. No new dependency: the provider uses `fetch` and finishes WAV files in TypeScript, because the studio's own computer has no `ffmpeg` (WanGP's bridge does that work today).
- Docs: `docs/install.md` and `docs/make-a-game.md`.
- Built on the `higgsfield` branch, because it reuses that branch's paid-maker approval and maker choice.
