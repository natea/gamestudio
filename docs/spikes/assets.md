# Asset test

Task 1.2, run on the DGX Spark on 2026-12-17 between 01:21 and 01:38 UTC. One small set for a fox adventure game, requested from Deepy Prime in plain language.

**Result:** all 12 files open in a Phaser 4.3 or three.js 0.187 page (`viewer/`). No blocked model was used. The art is good enough to build with. The user listened to the sounds, kept four and asked for the sword and footstep to be redone; the new takes have only been measured.

![Every picture and model in the test page](images/viewer.png)

| Asset | Model | Policy | Time | Retries | Notes |
| --- | --- | --- | --- | --- | --- |
| Fox sprite | Z-Image Turbo, then BiRefNet | Allowed | about 10 s | 0 | Follows the brief |
| Slime sprite | Z-Image Turbo, then BiRefNet | Allowed | 10 s | 0 | The unwanted floor shadow went with the cutout |
| Moss texture | Z-Image Turbo | Allowed | 10 s | 0 | No visible seam when tiled; repeats are noticeable |
| Cobblestone texture | Z-Image Turbo | Allowed | 11 s | 0 | No visible seam; looks more realistic than hand-painted |
| Chest model | Z-Image Turbo, TRELLIS.2, TRELLIS.2 Texture | Allowed | 183 s for 3D | 0 | 99,831 triangles, 12.9 MB; first run, includes one-time compiling |
| Lantern model | Z-Image Turbo, TRELLIS.2, TRELLIS.2 Texture | Allowed | 50 s for 3D | 0 | 19,015 triangles, 9.1 MB; more realistic than the chest |
| Music loop, 30 s | ACE-Step 1.5 Turbo | Allowed | 51 s for the second take | 1 | Deepy redid it because the first take went silent at 24 s. Cut from a longer take, so the loop point may be audible |
| Voice line | Qwen3-TTS 1.7B | Allowed | 39 s with loading | 0 | 4.0 s |
| Chest creak | Stable Audio 3 Small SFX | Conditional | 1 to 2 s | 0 | Sound for 1.4 s of 2 s |
| Coin chime | Stable Audio 3 Small SFX | Conditional | about 1 s | 0 | Sound for 0.5 s |
| Sword swing | Stable Audio 3 Small SFX | Conditional | about 1 s | 1 | First take had only 0.1 s of sound. Redone with a longer description: 0.8 s |
| Footstep | Stable Audio 3 Small SFX | Conditional | about 1 s | 1 | First take peaked at -24 dB. Redone and raised 5 dB: peak -3 dB |

Times come from the gaps between output file times, so they include model loading where noted. Deepy's own thinking time adds roughly a minute per request.

## What we learned

- **Deepy could not cut out the sprites.** It only offers background removal inside its app builder. We ran WanGP's BiRefNet directly with `tools/render-host/cutout.py` (26 s for both). The studio's plugin has to do this step itself.
- WanGP's default cutout model is U2-Net, not BiRefNet, so the model must be named explicitly.
- Deepy followed the model rules in all four requests. When it could not find BiRefNet it stopped and said so instead of switching models.
- Triangle limits work: asking for 20,000 gave 19,015. Textures still make the files large, so they need compressing for the web.
- Sound volumes vary by about 25 dB. The studio should trim silence and even out loudness on import.
- Styles drift between requests (cartoon chest, realistic lantern), which supports the style reference feature in the design.
- Stable Audio 3 needs its license confirmed before any sound made with it ships.

## Redone sounds

Three takes of each were made directly in WanGP, not through Deepy, in one 10 second run. We kept seed 11 of both, trimmed the silence and raised the volume. Longer sound descriptions and a 2 second length worked better than asking for 1 second.

## Spark readings

| Run | Length | Hottest system chip | Hottest GPU | Peak GPU power |
| --- | --- | --- | --- | --- |
| Chest | 3 min 54 s | 87 C | 73 C | 59 W |
| Audio | 5 min 6 s | 68 C | 57 C | 32 W |
| Pictures | 2 min 42 s | 77 C | 65 C | 33 W |
| Lantern | 1 min 34 s | 81 C | 70 C | 52 W |

No crashes with the GPU clock capped at 2000 MHz.
