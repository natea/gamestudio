# Design

## Context

- People open the production studio at `http://<tailscale name>:4777`. Tailscale encrypts that traffic, but a browser doesn't know it, so `navigator.mediaDevices` is missing there. It exists on `127.0.0.1` and on any HTTPS page.
- Each open game's preview has its own server on a free port (`serveGame`), shown in an iframe. An HTTPS page may not show an HTTP iframe.
- Both servers go through one function, `listen` in `packages/playtest/src/listen.ts`, which checks the host name and answers on 127.0.0.1 and the shared address.
- On the Spark, two other projects hold Whisper large-v3-turbo weights in their own environments. Nothing serves them.
- The server's graphics card shares its memory with everything else. WanGP stops itself when less than 20 GB is free.
- The service's user is Tailscale's operator there, so it may ask for certificates without root.

## Goals / Non-Goals

**Goals:**
- No recording leaves the user's own computers.
- Existing links, bookmarks, the deploy script and the health check keep working unchanged.
- The studio stays usable when the speech service or the certificate is missing.

**Non-Goals:**
- Words appearing while the user is still talking, a wake word, or sending by voice.
- The studio talking back.
- A Settings form for the speech address. It is set by the installer, or by hand in the environment.
- Speaking into other fields, such as an asset's note or the store page.

## Decisions

### 1. whisper.cpp as its own service
One program without Python, running Whisper large-v3-turbo on the graphics card. The source is pinned to a commit and the model to a checksum. It listens on 127.0.0.1:4779 only, with its own memory limit, so it can restart or fail without the studio.

- *Alternative: use the weights and environment of another project on the server.* Saves 1.6 GB, but an update or cleanup there would break speech here.
- *Alternative: the browser's own speech recognition.* No server needed, but Chrome sends the sound to Google, and support differs by browser.

### 2. Recordings go through the studio
The page posts to `/api/speech`, which needs the studio's key, and the studio passes it on. The speech service has no login of its own, so it must not be reachable from the network.

### 3. The page makes one plain format
Browsers record WebM or MP4. The page decodes its own recording and sends 16 kHz, one-channel, 16-bit WAV. The server never decodes an unknown format and needs no ffmpeg. Five minutes is under 10 MB.

### 4. Silence is stopped before the model
Whisper makes up words for silence. The studio checks the loudest sample and answers "Nothing was heard" itself.

### 5. HTTPS inside the shared listener
`listen` opens a second port with TLS on the shared address once there is a certificate: the studio's port plus one, and a free port for each preview. The certificate comes from `tailscale cert`, is asked for again daily, and a renewed one replaces the old on the same port. The origin check and the page's frame policy follow the scheme of the request.

- *Alternative: `tailscale serve` in front of the studio.* It renews certificates itself, but each preview's port changes, so every opened game would have to edit the computer's Tailscale settings.
- *Alternative: HTTPS only.* Simpler to explain, but it breaks every saved link and the scripts.

### 6. The words go in the box, never straight to the agent
A request starts minutes of work and can cost money. The user reads the words first. They are added after what is already typed.

## Risks / Trade-offs

- [2 GB of shared memory is always in use, and may push WanGP closer to its 20 GB stop] → The service is limited to 8 GB and can be stopped alone with one command.
- [Tailscale's certificates are in a public log, so the server's name is public] → The docs say so. The server itself stays private, and this Spark's name is already there because other services use HTTPS.
- [A renewal drops requests in progress on the secure port] → It happens a few times a year, and the page asks again by itself.
- [Whisper mishears names and game terms] → The user corrects the box before sending.
- [The browser's sign-in is kept per address] → The Speak link carries the key after the `#`, as the studio's own link does.

## Migration Plan

1. `scripts/install-speech.sh spark` installs the service and adds `GAMESTUDIO_SPEECH` to the studio's environment. The running studio ignores it.
2. Merge, then `bun scripts/deploy.ts`, which waits for the studio to be idle and goes back by itself if the new version doesn't answer.

To go back, remove `GAMESTUDIO_SPEECH`, restart the studio, and disable `game-studio-speech`. No saved data changes.
