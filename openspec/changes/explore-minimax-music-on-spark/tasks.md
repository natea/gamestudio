# Tasks

## 1. Licence and policy

- [x] 1.1 Read the MiniMax-Music3 Community License and its Acceptable Use Policy at the pinned revision, and write what they mean for a sold game and a free game. Verify: a "Licence" section in design.md's Findings quoting the clauses it relies on.
- [x] 1.2 Add MiniMax-Music3 to `packages/core/policy/models.json` as `conditional` with its conditions. Verify: `bun test packages/core` passes, including a policy test that a file made by MiniMax-Music3 is conditional.

## 2. Safe place on the Spark

- [x] 2.1 Check the Spark's state (WanGP running and idle, free memory, free disk, clock cap, CUDA, `uv`) and create `~/minimax-music3`. Verify: readings recorded in design.md; folder exists; nothing in `~/wangp` changed.
- [x] 2.2 Write `~/minimax-music3/guard.sh` (busy-GPU and memory checks before start; memory, temperature, clock and time limits while running; per-second CSV and peak). Verify: a dry run of `sleep 5` under the guard writes a CSV and a peak line; a run started with a too-high floor refuses to start.

## 3. Install routes on ARM64

- [x] 3.1 Install `sglang-omni==0.1.3` in its own `uv` environment with Python 3.12 and check `import sglang_omni, torch` and `torch.cuda.is_available()`. Verify: the versions printed, or the exact failing step and error recorded in design.md.
- [x] 3.2 Install the Diffusers route (Diffusers at commit `dafe3733`, transformers, accelerate, soundfile, a CUDA 13 aarch64 PyTorch) in its own `uv` environment and check that `MiniMaxMusic3ModularPipeline` can be imported and CUDA works. Verify: as for 3.1.

## 4. Weights

- [x] 4.1 Check free disk, state the size, and download only the weight folders the installed routes need, at the deploy guide's pinned revision, into `~/minimax-music3/weights`. Verify: file sizes match the Hub's list; download size and free disk after recorded.

## 5. Measure

- [x] 5.1 Generate a 10 s instrumental clip under the guard with the first route that installed. Verify: a WAV file on the Spark, the guard CSV, time and peak memory recorded; or the exact error.
- [x] 5.2 Generate a 30 s instrumental game loop, twice (cold with loading, warm without). Verify: times with and without loading, peak memory (lowest available memory and PyTorch peak), format and sample rate from the file header, recorded with the commands.
- [x] 5.3 Check the 30 s track for vocals and its loop seam (level and spectrum at the join; a crossfaded loop version). Verify: results recorded, with what was not checked by ear stated plainly; one or two sample tracks kept in `~/minimax-music3/samples` and their paths recorded.
- [x] 5.4 If the first route failed or SGLang-Omni installed as well, repeat 5.1 and 5.2 with the other route. Verify: both routes' numbers or errors in design.md.

## 6. Recommendation

- [x] 6.1 Write the answer (runs / runs with limits / does not run), the comparison with ACE-Step 1.5 Turbo, and the recommendation in design.md. Verify: `openspec validate explore-minimax-music-on-spark` passes and the Findings section has every item the spec asks for.
- [ ] 6.2 Put the go/no-go for a studio MiniMax-Music3 music maker to the user. Verify: the user's answer is recorded in design.md. Stop here on no-go; a go starts a separate change for the maker.

## Workflow follow-up

- On a no-go, archive this change as exploration only, keeping the policy entry.
- On a go, propose a separate change for a MiniMax-Music3 `RenderProvider` and music routing.
