# Render host

Last checked: 2026-12-17 04:30 UTC. WanGP's web interface runs on the Spark with the Studio Bridge, and the studio uses it.

## Machine

| Item | Value |
| --- | --- |
| Machine | DGX Spark, reached with `ssh spark` |
| GPU | NVIDIA GB10, memory shared with the CPU (121 GiB usable) |
| Driver | 580.142 |
| System | Ubuntu 24.04.4, ARM (aarch64) |

## WanGP

| Item | Value |
| --- | --- |
| Version | v21.33, commit `431c830f358e80944b150e011eef00b669f35d02` |
| Location | `~/wangp` (code in `WanGP/`, Python in `venv/`, output in `outputs/`) |
| Python | 3.11 |
| PyTorch | torch 2.10.0+cu130, torchvision 0.25.0+cu130, torchaudio 2.10.0+cu130 |

### ARM differences

- `torchaudio` must be pinned to 2.10.0. Unpinned, it installs 2.11.0, and WanGP then fails to start.
- `onnxruntime` is not installed by WanGP's requirements here. We added 1.32.0, which runs on the CPU only.
- `torchcodec` 0.10.0 has no ARM build. No WanGP code imports it directly. Other libraries may need it for audio or video; untested.
- `taichi` has no ARM build. Only the Wan SCAIL pose code uses it.
- `decord` is left out because its Linux build is x86 only.
- WanGP's GPU memory allocator has no prebuilt ARM version. `python -m mmgp.allocator.build` builds it here, and Deepy's language model needs it.
- The GGUF kernels (`llamacpp_gguf_cuda` 1.0.33) have no ARM wheel. We built them from source with `tools/render-host/build-gguf.sh`.
- Deepy's language model calls a CPU library that only exists for x86. `tools/render-host/wangp-arm.patch` keeps all of that work on the GPU, and `rows_arm.cpp` replaces the table reader. Reapply both after a WanGP update, then rebuild the allocator.
- The Spark's GPU shares memory with the system, and its driver counts Linux's file cache as used. WanGP then saw 25 GB free when 71 GB was available, kept moving models out of memory, and Deepy crashed or returned garbage. The patch makes the allocator count the cache as free, less 24 GiB for the system.
- When WanGP is truly short of memory it can still move Deepy's model out and back, which failed here. Keep other large programs off the Spark while it renders.
- 3D generation needs no extra native add-ons.
- `--max-vram` breaks every generation on the Spark, because its GPU doesn't report memory size the way WanGP asks for it.
- PyTorch warns that the GB10 (capability 12.1) is newer than it officially supports (12.0). The first image still worked.

## Running a job

1. Stop vLLM with `docker stop qwen4-vllm`. The user stopped it on 2026-12-17 and it stays off until someone starts it. It needs about 91 GiB, so it can't share the machine with renders.
2. After every reboot, cap the GPU clock: `sudo nvidia-smi -lgc 208,2000`.
3. Run `~/wangp/guarded.sh job.json|commands.deepy [max_minutes]`. It refuses to start while vLLM runs. It stops the job if the GPU reaches 80 C, the system chip reaches 88 C, available memory drops below 25 GB, or the clock cap is missing. It writes readings to `~/wangp/runs/*.csv` every second.

Both this and `serve.sh` pause the work when the system chip reaches 84 C and continue at 76 C.

## Running the web interface for the studio

- Start: `ssh -f spark 'cd ~/wangp && nohup setsid ./serve.sh > runs/serve.out 2>&1 < /dev/null &'`. It has the same guards as above.
- Stop: `ssh spark '~/wangp/serve.sh stop'`. WanGP often ignores the normal signal, so after 15 seconds this forces it. Jobs are saved and continue after a restart.
- It only listens on the Spark itself. Reach it from another computer with `ssh -N -L 127.0.0.1:7860:127.0.0.1:7860 spark`, then open http://localhost:7860. The tunnel ends when the connection drops, so have your system restart it (launchd on a Mac, systemd on Linux).
- The bridge is WanGP's `plugins/studio_bridge`, turned on in `wgp_config.json`. Its jobs are in `~/.studio-bridge`.

- On 2026-12-18 Deepy hung twice before bridge 0.2.0: once after finishing its answer, once right at the start of one. Both times the GPU was idle and one thread used a full processor core. A third hang, recorded by the new bridge, was inside WanGP's `restore_cache` (`shared/llm_engines/snapshot_cache.py`): a copy of Deepy's saved conversation to the GPU that never finished. Why the copy stalls is unknown, and we don't know that the first two were the same. Bridge 0.2.0 recovers by itself and records each hang in `~/.studio-bridge/jobs/<id>/hang-N.txt`; read that file first.

`~/wangp/session.sh` is the older runner that stops and restarts vLLM. It has no guards, so don't use it.

## Crash on 2026-12-17

The Spark went down at about 00:00:42 UTC, during the 3D step of the first full Deepy run, with no clock cap. The logs stop with no shutdown, kernel crash or out-of-memory kill. 76 GB was available 42 seconds earlier. Two later boots also ended abruptly (01:00:27 and 01:03:22 UTC) with no render running; we don't know whether someone cut the power. Likely a power or heat cutoff; not proven.

- Three firmware updates marked high urgency are waiting: embedded controller 0x03000d07, system chip 0x02009e0f, USB-C power delivery 0x00000519.
- With the clock capped at 2000 MHz the same job finished. It peaked at 59 W, GPU 73 C and system chip 87 C, one degree under our cutoff. Cooling needs attention before long runs.
- The crash damaged 56 entries in `~/.triton/cache`, which made 3D fail with a `JSONDecodeError`. `tools/render-host/clean_cache.py` removes damaged entries, and WanGP rebuilds them.

## Deepy Prime defaults that are not safe for commercial games

On this install WanGP preselected these for Deepy Prime:

| Use | Default | Status in our policy | Action |
| --- | --- | --- | --- |
| Make an image | Qwen Image 2.1 Turbo | Blocked | Switched to Z Image Turbo in `wgp_config.json` |
| Edit an image | Qwen Image 2.1 Turbo | Blocked | Switched to Qwen Edit 2511, 4 steps; tested. Its speed add-on (850 MB) had to be downloaded by hand into `WanGP/loras/qwen` |
| Make a 3D model | TRELLIS.2 + SUPRA-Tex | Blocked | Switched to our own template, TRELLIS.2 + TRELLIS.2 Texture; tested |
| Texture a 3D model | SUPRA-Tex | Blocked | Still to change; do not use |
| Clone a voice | Index TTS 2 | Not classified | Do not use until its license is checked |

Naming a safe default is not enough. When the edit template failed once, Deepy switched to FLUX.2 Klein 9B (non-commercial) and repeated that choice in every later job of the same conversation, even when told not to. The studio now names the exact template in each request and gives each job its own conversation. It still checks which models made every file.

The original settings are saved in `~/wangp/wgp_config.default.json`.

## First image

![Fox sprite](spikes/images/first-image-z-image-turbo.jpg)

| Item | Value |
| --- | --- |
| Model | Z-Image Turbo 6B, 8-bit (Apache-2.0, allowed) |
| Settings | 1024x1024, 8 steps, guidance 0, seed 12345 |
| Job time | 28.3 s, including model loading and first-run compilation |
| vLLM unavailable | 5 min 22 s (22:42:35 to 22:47:57 UTC), mostly its own restart |

Prompt: "2D game sprite of a small brave fox adventurer with a red scarf and a wooden sword, full body, side view, clean thick outlines, flat cel shading, centered on a plain white background"

The style, pose and outline follow the prompt. The sword has a steel blade, not a wooden one. The background is white, so a game would still need a cutout step.

## First Deepy Prime job

One request to Deepy: a picture of a treasure chest, then a textured 3D model from it.

![Picture](spikes/images/chest-z-image-turbo.jpg)

![3D model from four sides, rendered in Blender](spikes/images/chest-trellis2-views.png)

| Item | Value |
| --- | --- |
| Picture | Z-Image Turbo, 1024x1024 |
| 3D model | TRELLIS.2 shape + TRELLIS.2 Texture, 183 s |
| Whole session | 3 min 54 s, including loading Deepy |
| Result | `spikes/models/chest-trellis2.glb`, 99,831 triangles, 2048 px textures, 12.9 MB |
| Also used | BiRefNet (background removal), DINOv3 (inside TRELLIS.2) |

The shape holds up from every side, including a plausible back. Flaws: small gaps where the top bands meet the wood, and weaker wood grain than the picture. 99,831 triangles is too heavy for a small prop, so it needs reducing. The file opens in Blender and in three.js.
