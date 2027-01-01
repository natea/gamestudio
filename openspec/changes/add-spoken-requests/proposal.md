# Proposal

## Why

Describing a game or a change is often easier to say than to type, above all on a phone. The server next to the graphics card can turn speech into text itself, so no recording has to leave the user's own computers.

## What Changes

- A **Speak** button next to the chat box and the description of a new game. The words are added to the box for the user to check. Nothing is sent by itself.
- A speech service on the server: whisper.cpp with Whisper large-v3-turbo, installed with `scripts/install-speech.sh`.
- The shared studio also answers over HTTPS, because browsers hide the microphone from a page that is not secure. The plain address keeps working, and its Speak link opens the secure one.
- Without a speech service nothing changes: no button, no second port.

## Capabilities

### New Capabilities
- `spoken-requests`: recording a request, turning it into text on the user's own computer, and the secure address that needs.

### Modified Capabilities
None.

## Impact

- `apps/studio/src`: a speech client, a `speech` API route, the Speak button in the chat and the new game form, and the secure address in the studio's state.
- `packages/playtest/src`: the shared listener also answers HTTPS, for the studio and every game's preview, with a certificate from Tailscale.
- `deploy/game-studio-speech.service` and `scripts/install-speech.sh`: a second systemd user service on the server. `scripts/install-service.sh` keeps its setting.
- The server: about 2 GB of the graphics card's shared memory, 1.6 GB of disk, and port 4778 on the Tailscale address.
- New outside parts, neither added to the studio's own packages: whisper.cpp (MIT) and OpenAI's Whisper large-v3-turbo weights (MIT). They write down requests and make no game assets, so the asset license rules don't apply.
- `docs/make-a-game.md` and `docs/run-as-a-service.md`.
