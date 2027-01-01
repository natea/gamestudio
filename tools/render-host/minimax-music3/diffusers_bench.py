"""MiniMax-Music3 through the Diffusers modular pipeline, all on the GPU (the Spark's memory is shared, so CPU offload saves nothing).

Usage: python -I diffusers_bench.py WEIGHTS_DIR OUT_DIR seconds:name [seconds:name ...]
Prints one JSON line per step with times and PyTorch's peak memory.
"""

import json
import os
import sys
import time

import soundfile as sf
import torch
from diffusers import ModularPipeline

weights, out = sys.argv[1], sys.argv[2]
clips = [(float(c.split(":")[0]), c.split(":")[1], int((c.split(":") + ["7"])[2])) for c in sys.argv[3:]]
LYRICS = os.environ.get("LYRICS", "[instrumental]").replace("\\n", "\n")
DESC = (
    "Instrumental only, no vocals, no singing, no voice. Upbeat adventure video game background music loop at 120 BPM "
    "in C major: bright plucked synth lead, warm pad, punchy bass, light steady drums. Same energy from the first beat "
    "to the last, no intro, no fade-out, no ending, so it can repeat seamlessly."
)


def log(**kw):
    print(json.dumps(kw), flush=True)


t0 = time.time()
pipe = ModularPipeline.from_pretrained(weights)
pipe.load_components(dtype=torch.bfloat16)
pipe.to("cuda")
torch.cuda.synchronize()
log(step="load", seconds=round(time.time() - t0, 1), allocated_gb=round(torch.cuda.memory_allocated() / 1e9, 2))

for seconds, name, seed in clips:
    torch.cuda.reset_peak_memory_stats()
    t1 = time.time()
    audio = pipe(
        prompt=DESC,
        lyrics=LYRICS,
        audio_duration=seconds,
        generator=torch.Generator("cuda").manual_seed(seed),
        output="audios",
    )[0]
    torch.cuda.synchronize()
    took = time.time() - t1
    path = f"{out}/{name}.wav"
    data = audio.T if hasattr(audio, "T") else audio
    data = data.float().cpu().numpy() if torch.is_tensor(data) else data
    sf.write(path, data, pipe.sampling_rate, subtype="PCM_16")
    log(
        step="generate",
        name=name,
        seed=seed,
        lyrics=LYRICS,
        asked_s=seconds,
        got_s=round(audio.shape[-1] / pipe.sampling_rate, 2),
        seconds=round(took, 1),
        peak_allocated_gb=round(torch.cuda.max_memory_allocated() / 1e9, 2),
        peak_reserved_gb=round(torch.cuda.max_memory_reserved() / 1e9, 2),
        sample_rate=pipe.sampling_rate,
        file=path,
    )
log(step="total", seconds=round(time.time() - t0, 1))
