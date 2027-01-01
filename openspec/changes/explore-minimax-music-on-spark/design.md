# Design

## Context

See proposal.md for why. What shapes the approach:

- **The Spark** (`docs/render-host.md`): NVIDIA GB10, compute capability 12.1, 121 GiB shared between CPU and GPU, Ubuntu 24.04 on aarch64, driver 580.142, CUDA 13.0 in `/usr/local/cuda-13.0`. WanGP's web interface runs all the time for the studio and holds about 43 GB of memory even when idle. Its `serve.sh` stops WanGP by itself if available memory falls below 20 GB, so a test that eats memory can take WanGP down without touching it. The Spark once went down under load with no logs.
- **What MiniMax publishes** (read 2026-12-31):
  - Hugging Face repo `MiniMaxAI/MiniMax-Music3`, 57.35 GB, not gated (`"gated": false` from the Hub API). `main` is at `1b525cc`; MiniMax's deploy guide pins `fbdf52f` (2026-08-14). Later commits only touch the README.
  - Deploy guide (platform.minimax.io/docs/guides/local-deploy-music-3): `uv pip install --prerelease=allow "sglang-omni==0.1.3"`, Python 3.10 to 3.12, PyTorch 2.11.0, CUDA 13, SGLang 0.5.16, tested on one H200. Gives `CUDA_VISIBLE_DEVICES=0 sgl-omni serve ...` for one GPU. No memory or speed numbers.
  - GitHub README (github.com/MiniMax-AI/MiniMax-Music3): "Inference uses two CUDA GPUs" (GPU 0 for the language models, GPU 1 for Flow Matching and the decoder) and "Inference requires two CUDA GPUs" under Limitations. The Hugging Face model card no longer says this; it says only "Inference requires CUDA". The deploy guide treats two GPUs as an option. So the two-GPU line is older text; the spike tests one GPU directly.
  - Diffusers route on the model card: a modular pipeline (`MiniMaxMusic3ModularPipeline`), not yet in a Diffusers release; install from commit `dafe3733fcfdbf3c48915fe77be3aef65b5d6a2d`. "The full precision fits under 24GB of VRAM", about 22 GB with automatic CPU offload. It loads only `language_model`, `condition_encoder`, `rvq_depth_decoder`, `transformer`, `vocoder`, `scheduler` and `tokenizer`, 28.5 GB of the 57.35 GB. SGLang-Omni's files (`qwen_7B` 18.5 GB, `flowmatching_vae.pth` 9.8 GB, `dav.pth` 0.5 GB) are the other half.
  - Input: lyrics with section tags (`[Intro]`, `[Verse]`, `[Chorus]`, `[Instrumental]`, `[Solo]`, `[Outro]` ...) and a music description. There is no instrumental switch; instrumental music has to be asked for with tags and the description. Output: 32 kHz, 16-bit stereo WAV. At most 9,000 frames at 25 frames a second.
- **The bar to beat**: ACE-Step 1.5 Turbo in WanGP, MIT licence, class `allowed`, 51 s for a 30 s loop (`docs/spikes/assets.md`), 4.4 min for the glowberry music job with Deepy (`docs/render-costs.md`).

## Goals / Non-Goals

**Goals:**
- A yes or no, with numbers, for "does MiniMax-Music3 make game music on this Spark", and which route.
- A licence reading the model policy can use.

**Non-Goals:**
- A studio music maker, a `RenderProvider`, or any change to WanGP. Those wait for a go.
- Songs with vocals, long tracks or tuning prompts beyond what a 30 s game loop needs.
- Speed tuning (quantisation, compilation) beyond what is needed to get a first number.

## Decisions

1. **Own folder, own environment.** Everything lives in `~/minimax-music3` on the Spark, with a `uv` environment per route (`.venv-sglang`, `.venv-diffusers`) and weights in `~/minimax-music3/weights`. Hugging Face's cache is pointed there with `HF_HOME`, so nothing lands in the shared `~/hf_cache`. Alternative: reuse WanGP's `venv`; rejected, it would risk WanGP and its pinned torch 2.10.
2. **Find out which route installs before downloading 57 GB.** Resolve and install each route's Python packages first (no GPU load). Only download the weight folders the route that installs needs. If only Diffusers installs, download its 28.5 GB subset.
3. **Try SGLang-Omni first, then Diffusers.** SGLang-Omni is the route MiniMax documents and serves an HTTP API that a studio maker could call like WanGP. Diffusers is the fallback: plain PyTorch, which has aarch64 CUDA 13 wheels (WanGP runs torch 2.10.0+cu130 here), and fewer native kernels. Alternative: ComfyUI, which the model card also lists; left out because it adds a third stack and the studio would still need its own API around it.
4. **A guard around every heavy run** (`~/minimax-music3/guard.sh`): refuses to start while the GPU is busy (WanGP rendering) or available memory is under 50 GB; kills the run if available memory drops under 35 GB (well above WanGP's 20 GB stop), if the GPU reaches 80 C or the system chip 88 C, or at a time limit; checks the clock cap is in force; logs memory, temperature and power every second to a CSV, and the peak.
5. **Peak memory is measured two ways**: the lowest `MemAvailable` the guard saw (what matters on shared memory), and PyTorch's `max_memory_allocated` inside the run where the route allows it.
6. **Instrumental and loop checks are measured, not only listened to**: the track is checked for vocals by asking for `[Instrumental]` only with "no vocals" in the description (a listening check by the user is noted as not done by me), and the loop seam is checked by comparing the level and spectrum of the last and first 50 ms and making a crossfaded loop version.

## Risks / Trade-offs

- [SGLang 0.5.16 or its kernels (sgl-kernel, flashinfer) have no aarch64 CUDA 13 wheels] → record the failing step; fall back to Diffusers.
- [PyTorch warns the GB10 (12.1) is newer than it supports] → it worked for WanGP; record any kernel error exactly.
- [The run eats shared memory and WanGP's guard stops WanGP] → guard floor at 35 GB, start only with 50 GB or more available, start with a 10 s clip.
- [The Spark goes down under load] → clock cap checked, temperature limits, short clips first, every run time-limited.
- [Unpinned Diffusers commit or main-branch weights change] → pin the Diffusers commit named on the model card and the weights revision the deploy guide names.

## Migration Plan

Nothing to migrate. To remove the spike: `rm -rf ~/minimax-music3` on the Spark and drop the policy entry.

## Findings

### Licence

Read 2026-12-31 from `LICENSE` at `main` (`1b525cc`); its SHA-1 (`fdcfd80f…`) is the same at the deploy guide's pinned `fbdf52f`. The repo is not gated, so downloading needs no sign-in or accepted terms.

- **Grant**: MIT-style. "use, copy, modify, merge, publish, distribute, sublicense" the weights, code and docs, free of charge. Clause 1 asks for the copyright notice "in all copies or substantial portions of the Software": that is the model and code, not the music it makes, so a game shipping only the tracks does not need it. We keep the licence link in the credits anyway.
- **Commercial terms (clause 3)**: "You shall prominently display "MiniMax-Music3" on the user interface of commercial product or service that uses the Software", and above "20 million US dollars" of aggregate yearly revenue from such products you need "a separate, prior written authorization from MiniMax" (api@minimax.io, subject "MiniMax-Music3 licensing - authorization request").
- **Safeguards (clause 4)**: only for "a product, service, or hosted service that permits the generation of outputs using the Software" for third parties. A game that ships finished tracks does not let anyone generate. The studio itself would fall under it only if offered to other people as a hosted music maker.
- **Output**: no clause on who owns the music. The disclaimer makes you "solely responsible" for using or distributing "the Software or outputs", and you indemnify MiniMax for your breaches. No restriction on training other models with the output.
- **Acceptable Use Policy (Exhibit A, "Last revised: August [6], 2026", MiniMax may update it)**: 19 bans. The ones a game can touch: item 1 (no infringing others' IP, so no "in the style of" a named artist's song), item 11 (content put "in or to any public environment" must be "clearly and prominently" disclosed as "machine-generated"), item 12 (no impersonating a real singer's voice), item 18 (no military use).

What it means:

| | Sold game | Free game |
| --- | --- | --- |
| May use the music | Yes | Yes |
| Show "MiniMax-Music3" in the game's own screens | Required ("commercial product") | Not required by clause 3 if the game earns nothing; required again as soon as it carries ads, in-app purchases or a paid tier. We recommend showing it anyway |
| Revenue limit | Written permission needed above US$20M a year, counted across you and your affiliates | n/a |
| Say the music is machine-made | Yes, item 11 applies to anything public | Yes |
| Who owns the music | Not stated; the licence neither claims nor grants it. Copyright in purely machine-made music may not exist in some countries (e.g. the US), so others might reuse it | Same |

**Policy class: `conditional`**, with two conditions the user confirms per game: the name is shown in the game's own screens, and revenue is under US$20M or MiniMax has given permission. The credits notice is "Music made with MiniMax-Music3". A non-commercial project is not checked, as for every other model. This is my reading, not legal advice; the ownership question is the one to put to a lawyer before a big release.

### The Spark before the spike (2026-12-31 20:57 UTC)

| Reading | Value | Command |
| --- | --- | --- |
| Arch, driver, CUDA | aarch64, 580.142, CUDA 13.0 (`nvcc` V13.0.88) | `uname -m`, `nvidia-smi`, `/usr/local/cuda-13.0/bin/nvcc --version` |
| WanGP | running (`wgp.py --server-port 7860`), idle: GPU 0 %, 11.3 GB GPU memory, 43 GB resident | `nvidia-smi --query-compute-apps=...`, `ps aux` |
| Memory | 121 GiB total, 78 GiB available, 9.7 GiB swap in use | `free -h` |
| Disk | 977 GB free | `df -h ~` |
| Clock cap | in force: 1989 MHz at idle, max 3003 | `nvidia-smi --query-gpu=clocks.gr,clocks.max.sm` |
| vLLM | not running | `docker ps` |
| `uv` | 0.13.7 at `~/.local/bin/uv` (not on the non-login PATH) | `~/.local/bin/uv --version` |

Folder: `~/minimax-music3` with `guard.sh`, `scripts/`, `runs/` (guard CSVs and peaks), `logs/`, `samples/`, `weights/`. `uv`'s cache is `~/minimax-music3/.uv-cache` and Hugging Face's is `~/minimax-music3/.hf`, so nothing lands in the shared caches, and no Hugging Face token is used.

`guard.sh NAME MAX_SECONDS command...` refuses to start if the GPU is above 5 % in any of 5 one-second samples (WanGP rendering), if less than 50 GB is available, or if vLLM runs; it stops the command if available memory falls under 35 GB (WanGP's `serve.sh` stops WanGP at 20 GB), at GPU 80 C, system chip 88 C, a clock above 2050 MHz for 3 s, or the time limit. Dry runs: `guard.sh dry-sleep 30 sleep 5` wrote a 6-line CSV and `min_avail_gb=78 ... stopped_by=none`; `START_AVAIL_GB=500 guard.sh dry-refuse 30 sleep 1` refused with exit 3; `guard.sh dry-timeout 2 sleep 30` stopped it with `stopped_by=time limit 2s`.

### Install on ARM64

**SGLang-Omni 0.1.3: installs, with one workaround.**

- `uv venv .venv-sglang --python 3.12`, then `uv pip install --dry-run --prerelease=allow "sglang-omni==0.1.3"` resolves 283 packages for aarch64, all CUDA 13 builds: torch 2.11.0, sglang 0.5.16, sglang-kernel 0.4.5, flashinfer-python 0.6.14, flash-attn-4 4.0.0b19, sgl-deep-gemm 0.1.4.post1, mooncake-transfer-engine-cuda13 0.3.14.
- The real install fails in 15 s: `error: Failed to build pynini==2.1.6.post1` ... `extensions/_pywrapfst.cpp:1338:10: fatal error: fst/util.h: No such file or directory`. pynini publishes only x86_64 wheels (2.1.6.post1 and 2.1.7), so on ARM it builds from source and needs the OpenFst headers. It comes in through `wetextprocessing` (text normalisation for SGLang-Omni's speech models); the MiniMax-Music3 code (`sglang_omni/models/minimax_music3/`) imports neither.
- Workaround: `printf "pynini\nwetextprocessing\n" > scripts/sglang-excludes.txt; uv pip install --prerelease=allow --excludes scripts/sglang-excludes.txt "sglang-omni==0.1.3"`: 280 packages in 42 s, 8.2 GB.
- Check: `python -c "import sglang_omni, torch; ..."` prints `0.1.3 2.11.0+cu130 13.0 True NVIDIA GB10 (12, 1)`; `import sgl_kernel, flashinfer` works.
- SGLang-Omni 0.1.3 has a `single-gpu` layout for this model (`MiniMaxMusic3SingleGPUPipelineConfig`, chosen automatically when one GPU is visible): both stages on GPU 0, the acoustic stage in FP32 and compiled with `torch.compile`. So "requires two CUDA GPUs" in the GitHub README is out of date for this version.

**Diffusers at `dafe3733`: installs cleanly.** `uv venv .venv-diffusers --python 3.12; uv pip install "torch==2.11.0" "git+https://github.com/huggingface/diffusers@dafe3733fcfdbf3c48915fe77be3aef65b5d6a2d" transformers accelerate soundfile`: 70 packages, 4.6 GB: torch 2.11.0+cu130, diffusers 0.40.0.dev0, transformers 5.24.1, accelerate 1.16.0, soundfile 0.14.0. `from diffusers import MiniMaxMusic3ModularPipeline` works and CUDA is available.

### Weights

`scripts/download.sh`: `hf download MiniMaxAI/MiniMax-Music3 --revision fbdf52fbaaca799592917417eb05f1899f1255ec --local-dir weights/MiniMax-Music3-fbdf52f`, anonymous, with its own `HF_HOME`. 88 files, 57,353,414,082 bytes, 8 min 59 s. Free disk went from 977 GB to 914 GB (with both environments and caches; the whole folder is now 63 GB). No sign-in or licence prompt.

The Diffusers pipeline's `modular_model_index.json` points each part at the Hub id, so loading from the local folder still tried the network (`OfflineModeIsEnabled: Cannot reach .../rvq_depth_decoder/config.json`). Fix: `weights/diffusers-local/`, symlinks to the seven Diffusers folders and a copy of the index with the local path.

### Runs

Every run went through `guard.sh` with `MIN_AVAIL_GB=30` (5 GB lower than planned, still 10 GB above WanGP's stop), the clock cap in force (1982 to 1989 MHz throughout), WanGP running and idle. Prompt for every track: lyrics `[Instrumental]` (SGLang) or `[instrumental]` (Diffusers), and the description "Instrumental only, no vocals, no singing, no voice. Upbeat adventure video game background music loop at 120 BPM in C major: bright plucked synth lead, warm pad, punchy bass, light steady drums. Same energy from the first beat to the last, no intro, no fade-out, no ending, so it can repeat seamlessly."

**SGLang-Omni, one GPU** (`scripts/sglang-bench.sh`: `sgl-omni serve --model-path weights/MiniMax-Music3-fbdf52f --model-name MiniMaxAI/MiniMax-Music3 --host 127.0.0.1 --port 8013 --mem-fraction-static 0.28 --max-running-requests 2`, then `POST /v1/audio/speech` with `max_new_tokens` 250 or 750):

| Run | What failed or what it made | Time |
| --- | --- | --- |
| `sglang-a`, `--mem-fraction-static 0.2` | `ValueError: Loaded weights leave no GPU memory for the KV cache under --mem-fraction-static=0.2. Raise --mem-fraction-static above 0.239` | 158 s to fail |
| `sglang-b`, 0.28 | `FileNotFoundError: [Errno 2] No such file or directory: 'ninja'`: flashinfer compiles its kernels for the GB10 (sm121) on first use and needs `ninja` and `nvcc` on `PATH`. Fixed by putting `.venv-sglang/bin` and `/usr/local/cuda-13.0/bin` on `PATH` | 156 s to fail |
| `sglang-c` | 10 s clip, seed 7 | ready after 180.6 s (first start, with kernel compiling); clip 49.7 s |
| `sglang-d` | 30 s track, seed 7: 30.02 s. Seed 11: stopped by itself at 13.33 s (`finish_reason=stop`) | ready 130.4 s; 156.6 s; 65.2 s |
| `sglang-e` | 10 s warm-up, then 30 s seed 7 again (byte-identical to `sglang-d`'s, so output is reproducible per seed), then seed 3: stopped at 12.97 s | ready 130.4 s; 46.1 s; 157.5 s; 62.7 s |

- Time for a 30 s track: **157 s warm** (`sglang-e`), 287 s from a cold start (130 s to ready, of which 101 s is reading the 16 GB language model from disk, plus 157 s). The autoregressive part makes about 5 frames a second (750 frames in 145 s); the music needs 25 a second, so it runs at about one fifth of real time.
- Memory: the server's processes hold 34.7 GB of GPU memory (`nvidia-smi --query-compute-apps`); available system memory fell from 82 to 40 GB (42 GB used, including the CPU side). Lowest available: 40 GB.
- Power: GPU 31 to 48 W while generating.

**Diffusers** (`scripts/diffusers_bench.py weights/diffusers-local OUT seconds:name:seed ...`, bf16, all on the GPU, no offload: on shared memory, offloading to the CPU saves nothing):

| Run | What failed or what it made | Time |
| --- | --- | --- |
| `diffusers-a` | `OfflineModeIsEnabled` (see Weights) | 5 s |
| `diffusers-b` | `AttributeError: 'numpy.ndarray' object has no attribute 'float'`: the model card's example calls `.float()` on the output, but the pipeline returns NumPy by default. Fixed in my script | load 111.9 s |
| `diffusers-c` | 10 s clip; then "30 s" with lyrics `[instrumental]`: stopped by itself at 14.88 s | load 95.9 s; 44.5 s; 67.2 s |
| `diffusers-d` | lyrics `[intro] [instrumental] [instrumental] [solo] [instrumental] [instrumental]`, one tag a line: seed 7 and seed 11 both full 30.02 s; seed 3 stopped by the guard (heat, below) | load 94.6 s; 144.3 s; 143.6 s |

- Time for a 30 s track: **144 s warm**, 239 s from cold (95 s load).
- Memory: PyTorch peak 24.5 GB allocated, 25.6 GB reserved; the model alone is 23.5 GB. Available system memory fell from 83 to 56 GB (27 GB used). So the model card's "under 24GB" is about right for the weights; generation needs about 1 GB more.
- Power: GPU 17 W during the language-model part, up to 53 W during the flow-matching part.

### The heat stop (21:57:38 UTC)

Sustained load is the limit on this Spark, not memory. The runs above went back to back from 21:14 to 21:57 UTC with only seconds between them. On the third 30 s track of `diffusers-d` the system chip went from 80 C to 86 C and 88 C in two seconds (GPU only 60 C and 17 W at that moment). My guard stopped the run at 88 C, and WanGP's `serve.sh`, which has the same 88 C stop, stopped WanGP in the same second (`GUARD STOP: SoC 88C`, `EXIT=137` in `~/wangp/runs/serve-20261230-132931.log`). No studio job was running. With the coordinator's go, I restarted WanGP with the documented command at 21:59:36 UTC; it came back with the Studio Bridge ready (bridge 0.2.0, 0 jobs).

System chip (`soc`, hottest thermal zone) during `diffusers-d`, every 30 s from the guard's CSV:

| Seconds | 0 | 30 | 60 | 90 | 120 | 150 | 180 | 210 | 240 | 300 | 330 | 390 | 420 | 421 | 422 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chip C | 53 | 67 | 66 | 64 | 67 | 69 | 70 | 75 | 76 | 73 | 73 | 78 | 80 | 86 | 88 |
| GPU % | 0 | 0 | 2 | 2 | 93 | 93 | 93 | 95 | 95 | 93 | 93 | 93 | 93 | 93 | 93 |

Every run reached 80 C or more: first 80 C after 137 s (`sglang-c`, during loading), 254 s (`sglang-d`), 362 s (`sglang-e`), 209 s (`diffusers-c`), 371 s (`diffusers-d`); peaks 80, 82, 80, 80, 88 C. One 30 s track from a cool chip (about 50 C) stays at or under 82 C; three in a row do not. Loading, which is mostly CPU and disk, already heats the chip to the mid-60s. `guard.sh` now stops at 80 C, below WanGP's 84 C pause and 88 C stop.

### Output, instrumental, loops

- **Format**: SGLang-Omni: WAV, 16-bit PCM, stereo, **32 kHz** (`file`: "RIFF ... Microsoft PCM, 16 bit, stereo 32000 Hz"). Diffusers: WAV, stereo, **44.1 kHz** (`pipe.sampling_rate` 44100; written as 16-bit). The two routes use different decoders (`flowmatching_vae.pth` and `dav.pth` against the Diffusers `transformer` and `vocoder`), so they do not give the same audio for the same seed.
- **Length is not guaranteed.** `max_new_tokens` and `audio_duration` are only upper limits. With the single `[Instrumental]` tag, 3 of 4 thirty-second requests ended by themselves at 13 to 15 s, the last 1 to 2 s fading (seed 11: trailing 0.89 s of silence). With six section tags, 2 of 2 ran the full 30 s. A maker would have to ask for several sections and check the length it gets.
- **Instrumental only: not checked by ear.** There is no instrumental switch; I asked for it in the tags and description. I did not listen to the tracks and ran no vocal detector, so whether any voice appears is unknown. Someone has to listen.
- **Loops: they do not loop as made.** Measured with `scripts/loopcheck.py` (level and spectrum of the last and first 50 ms, the waveform jump where the end meets the start, compared with the track's 99th-percentile sample step):

| Track | Length | Start / end level | Jump at the join vs typical step | Shape |
| --- | --- | --- | --- | --- |
| SGLang seed 7 (`samples/sglang-d/loop30-seed7.wav`) | 30.02 s | -52.9 / -17.3 dB | 0.162 vs 0.050 (a click) | quiet start with a dip to -45 dB at 4 s, builds to -12.6 dB at the end |
| Diffusers tags seed 7 (`samples/diffusers-d/loop30-tags-seed7.wav`) | 30.02 s | -33.2 / -33.5 dB | 0.016 vs 0.076 | loud for 17 s (-15 to -20 dB), then 10 dB quieter for the last 13 s |
| Diffusers tags seed 11 (`samples/diffusers-d/loop30-tags-seed11.wav`) | 30.02 s | -33.2 / -18.7 dB | 0.039 vs 0.079 | steady -17 to -20 dB except dips at 2 s and 10 s; the most even |

  Despite "no intro, no ending, same energy", the tracks start soft and change level part way. An equal-power 0.5 s crossfade of the end into the start (`*-loop.wav` next to each track) removes the click (jump 0.002 to 0.08), but cannot hide a 15 to 35 dB level change. Whether a loop sounds seamless, and whether the beat lines up across the join, needs listening; not checked. The studio's music loops would still need trimming to whole bars and a crossfade, as ACE-Step's do.
- Peaks reach 0.0 dBFS on most tracks; the studio's finish step lowers music to -6 dB peak anyway.
- **Sample tracks kept on the Spark**: `~/minimax-music3/samples/diffusers-d/loop30-tags-seed11.wav` (and its `-loop.wav`) and `~/minimax-music3/samples/sglang-d/loop30-seed7.wav`. All other runs' files are in `~/minimax-music3/samples/`.

### Answer: runs, with limits

MiniMax-Music3 installs and makes music on the DGX Spark, on its one GPU and on ARM64, by both routes. The limits: about 2.5 minutes per 30 s track, a heat ceiling that allows one track at a time from a cool chip, a length that has to be coaxed with section tags, and tracks that do not loop as made.

| | MiniMax-Music3, Diffusers | MiniMax-Music3, SGLang-Omni | ACE-Step 1.5 Turbo in WanGP (today) |
| --- | --- | --- | --- |
| Licence class | `conditional`: show "MiniMax-Music3" in a sold game, permission above US$20M a year | same | `allowed` (MIT) |
| Time per 30 s track, model loaded | 144 s | 157 s | 51 s (second take, `docs/spikes/assets.md`) |
| From a cold start | 239 s | 287 s | 4.4 min for a whole job with Deepy (`docs/render-costs.md`) |
| Memory used | 27 GB (PyTorch peak 24.5 GB) | 42 GB (34.7 GB on the GPU) | not measured here |
| Install on the Spark | clean, but Diffusers from an unmerged pull-request commit | needs `pynini` excluded and `ninja`/`nvcc` on `PATH` | installed, part of WanGP |
| Output | WAV 44.1 kHz stereo | WAV 32 kHz stereo | `.ogg` after the studio's finish step |
| Full 30 s | 2 of 2 with six section tags; 1 of 1 stopped at 15 s with one tag | 1 of 3 with one tag (others stopped at 13 s); six tags not tried | one take went silent at 24 s |
| Loops as made | no (level changes, click at the join; crossfade fixes the click) | no | cut from a longer take; loop point may be audible |
| Heat | 80 C after 209 to 371 s; three tracks in a row reached 88 C and stopped WanGP | 80 to 82 C per run | not measured here |
| Sounds better? | **not judged: nobody has listened** | same | |

**Recommendation: no-go for a studio music maker now; listen first.** On everything measured, MiniMax-Music3 is worse for the studio's 30 s loops than the ACE-Step model it already uses: three times slower, a stricter licence that puts a name in every sold game's screens, and the same loop problems. Its only possible advantage is how the music sounds, which this spike could not judge. So:

1. The user listens to `~/minimax-music3/samples/diffusers-d/loop30-tags-seed11.wav` and `~/minimax-music3/samples/sglang-d/loop30-seed7.wav` (copy with `scp spark:minimax-music3/samples/diffusers-d/loop30-tags-seed11.wav .`) next to an ACE-Step loop from the studio, and says whether any voice appears and whether it is clearly better.
2. If it is not clearly better: stop here, archive this change as exploration, keep the policy entry (so a file made with it is still recognised) and, if the disk is wanted back, `rm -rf ~/minimax-music3` (63 GB).
3. If it is clearly better: a separate change for a maker, built on the Diffusers route (less memory, 44.1 kHz, no workarounds), running one track at a time behind an 80 C limit with a cool-down to about 55 C between tracks, never while WanGP renders, asking for several section tags, checking the length it got and remaking short takes, then trimming to whole bars with a crossfade. The studio would also need to show the "MiniMax-Music3" condition when a game uses it. Speed-ups not tried here (FP8, `--quantization`, `cache_dit` in SGLang-Omni) could be measured in that change.

### Not checked

- Whether the tracks contain any voice, and how they sound; nobody listened.
- Whether a crossfaded loop sounds seamless or keeps the beat across the join.
- SGLang-Omni with several section tags; more than three seeds per route; tracks longer than 30 s.
- Quantised or cached speed-ups; two requests at once.
- Running next to a WanGP render (deliberately not done).
- ComfyUI, the third route the model card names.
