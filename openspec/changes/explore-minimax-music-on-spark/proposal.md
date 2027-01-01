# Proposal

## Why

The studio makes game music today with ACE-Step 1.5 Turbo inside WanGP on the user's DGX Spark: MIT licensed, about 51 s for a 30 s loop, but one take went silent part way and its loops are cut from longer takes. MiniMax released open weights for MiniMax-Music3 in August 2026, and its hosted music API has been closed to new users since 2026-08-20, so running the weights locally is the only way to use it. Nobody has published whether it runs on a DGX Spark: MiniMax tested it only on one NVIDIA H200, its GitHub README says it needs two CUDA GPUs while its own deploy guide gives a single-GPU command, and the Spark is ARM64 (aarch64) with memory shared between the CPU and GPU.

This change is a spike. It answers, with measurements on the user's own Spark, whether MiniMax-Music3 can make game music there, how well, at what cost in memory and time, and under what licence terms. The deliverable is the measured answer and a written recommendation, not a studio feature.

## What Changes

- **Read the licence** (MiniMax-Music3 Community License) and record what it means for a game that is sold and a game that is given away, and how the studio's model policy should classify it.
- **Try to install it on the Spark**, in its own folder (`~/minimax-music3`) and Python environment made with `uv`, beside WanGP and without touching it. Try the routes MiniMax and Hugging Face name: SGLang-Omni (`sglang-omni==0.1.3`) and the Diffusers modular pipeline. Record which route installs on ARM64 and the exact failing step and error for any that does not.
- **If a route runs, measure it**: peak memory, seconds to make a 30 s instrumental track, whether the output can be instrumental only, whether it loops cleanly, output format and sample rate. Keep one or two sample tracks on the Spark.
- **Write the findings and a go/no-go** into this change's `design.md`, compared with ACE-Step 1.5 Turbo, the studio's current music model.
- **Only after a go from the user**, a later change may add a MiniMax-Music3 music maker to the studio. This change adds no studio code beyond the model policy entry.

## Capabilities

### New Capabilities
- `local-music-model-evaluation`: how a candidate local music model is judged before the studio may use it for game music: its licence class in the model policy, the evidence a spike must record (install route, memory, speed, instrumental output, loop quality, format), and the safety limits that protect the shared render host while it is tested.

### Modified Capabilities
None. `openspec/specs/` is empty because earlier changes are not archived. The existing asset requirements (approval, versions, the licence check before release) keep holding; this change only adds an entry to the model policy that those checks read.

## Impact

- `packages/core/policy/models.json`: one entry for MiniMax-Music3, class `conditional` with its display and revenue conditions, after the licence review.
- `openspec/changes/explore-minimax-music-on-spark/design.md`: the findings, numbers, commands and recommendation.
- The Spark: a new folder `~/minimax-music3` with its own `uv` environment, about 29 to 58 GB of weights depending on the route, and sample tracks. WanGP in `~/wangp` is not changed, stopped or restarted. 977 GB of disk was free on 2026-12-31.
- No new dependency for the studio itself, and nothing changes for users unless a later change adds the maker.
