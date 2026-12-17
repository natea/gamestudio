# Decision: go

Task 1.5, 2026-12-17.

**The asset pipeline is good enough to build on and to ship small games with.** We continue with the plan in `design.md`.

| Question | Answer | Evidence |
| --- | --- | --- |
| Are commercially safe models good enough? | Yes for sprites, textures, props, music and voice | `assets.md`: 12 files, none from a blocked model |
| Can one request survive a restart? | Yes. We killed WanGP in the middle of a 3D job. It resumed, kept its picture and finished | Bridge job `spike-crate-2`, second attempt, 333 s in all |
| Do we learn which models made a file? | Yes, including cutout, texturing and the encoder inside TRELLIS.2 | The same job named five models |
| Who writes the games? | A coding agent, as planned | `builders.md` |

## What we learned that changed the design

- TRELLIS.2 can't make fewer than 20,000 triangles. The limit for models is now 25,000.
- Deepy can't cut out sprites, trim sound or resize files. The bridge does that after each job.
- Deepy sometimes starts to rebuild a model by hand with code. The bridge now has a time limit and prefers generated files. Hand-coded files count as unreviewed and are held back.
- Deepy can pick a different variant than the one asked for. On 2026-12-17 it used TwinFlow Z-Image Turbo instead of Z-Image Turbo. Checking results, not requests, caught it.
- Deepy repeats its own earlier choices. In a shared conversation it kept using a non-commercial FLUX model against its instructions, so each asset job now has its own conversation and names its exact template.
- Chrome no longer has a switch to block WebRTC in a page. A hostile game could send packets out, but it has no studio data to send.
- In an isolated preview, WebGL refuses pictures that were not loaded with `crossOrigin`. The templates now do this.

## Still open

- **Sound effects** need registration with Stability AI before a game with them is sold.
- **The license list** has been read by one agent only. A person must check it before the first sale.
- **FLUX 3, Hi3D and Index TTS 2** have licenses we have not read in full, so they stay blocked for games we sell.
- **The Spark crashed once** during 3D work, most likely from power or heat. It has run every job since with a capped clock and pauses when hot.
- **Rigged characters** are still not possible.
