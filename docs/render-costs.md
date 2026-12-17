# Render costs

Made by `scripts/render-costs.ts` from the studio's recorded jobs. "Typical time" is the median of the jobs whose file could be used. Times include Deepy's thinking and model loading, not waiting in line.

## glowberry

| Type | Assets made | Jobs | Held back for license | Failed or cancelled | Typical time | Total time |
| --- | --- | --- | --- | --- | --- | --- |
| sprite | 9 | 30 | 7 | 12 | 34 s | 21.2 min |
| image | 1 | 4 | 0 | 3 | 75 s | 9.6 min |
| music | 1 | 1 | 0 | 0 | 4.4 min | 4.4 min |

35.2 min of render time in 35 jobs, of which 14.6 min went into files that could be used. GPU: NVIDIA GB10.

### Files that could be used

| Asset | Version | Time | Models |
| --- | --- | --- | --- |
| fox | 1 | 1.8 min | z_image, birefnet-general |
| fox | 2 | 94 s | z_image, birefnet-general |
| night-music | 1 | 4.4 min | ace_step_v1_5_turbo_lm_1_7b |
| owl | 1 | 69 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| forest-floor | 1 | 75 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on) |
| den | 1 | 42 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| tree-oak | 1 | 30 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| tree-pine | 1 | 37 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| bush | 1 | 32 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| berry | 1 | 32 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| moon | 1 | 32 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| sun | 1 | 28 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |
| den | 2 | 34 s | qwen_image_edit_plus2_20B, Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16 (add-on), birefnet-general |

<!-- notes -->

## Reading these numbers

- More than half of the time was lost to setup faults that are now fixed, not to bad pictures: one first download of a 20 GB model (two jobs, 15.5 min), Deepy choosing a blocked FLUX model, and Deepy crashing when WanGP misread the Spark's free memory. The crashes were recorded as "cancelled" before the bridge learned to report them as failures.
- Since the fixes, 9 of 9 picture jobs gave a usable file, at 28 to 75 s each. One of them, the den, was redone because the fox from the style picture appeared in it.
- A full set like this one (10 pictures and 1 music track) should take about 12 minutes of render time.
- No 3D models, sound effects or voices were made for this game. Their times from the first tests are in [spikes/assets.md](spikes/assets.md).
