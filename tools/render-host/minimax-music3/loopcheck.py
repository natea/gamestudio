"""Measures a music file for use as a game loop and writes a crossfaded loop version.

Usage: python -I loopcheck.py in.wav out-loop.wav [crossfade_seconds]
Prints JSON: format, length, leading and trailing silence, level and spectrum at the end and start,
the jump in the waveform where the end meets the start, compared with the track's typical step.
"""

import json
import sys

import numpy as np
import soundfile as sf

src, dst = sys.argv[1], sys.argv[2]
fade = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
info = sf.info(src)
x, sr = sf.read(src, always_2d=True, dtype="float64")
mono = x.mean(axis=1)


def db(v):
    return float(20 * np.log10(max(v, 1e-9)))


def rms(a):
    return float(np.sqrt(np.mean(a**2))) if len(a) else 0.0


def centroid(a):
    if len(a) < 16:
        return 0.0
    spec = np.abs(np.fft.rfft(a * np.hanning(len(a))))
    freqs = np.fft.rfftfreq(len(a), 1 / sr)
    return float((spec * freqs).sum() / max(spec.sum(), 1e-12))


def silence(a, from_end=False, floor_db=-50.0):
    win = int(0.01 * sr)
    seq = a[::-1] if from_end else a
    for i in range(0, len(seq) - win, win):
        if db(rms(seq[i : i + win])) > floor_db:
            return i / sr
    return len(seq) / sr


w = int(0.05 * sr)
steps = np.abs(np.diff(mono))
seam = float(np.abs(x[0] - x[-1]).max())
# Level over the track in 1 s windows, to spot a take that goes quiet part way.
sec = [round(db(rms(mono[i : i + sr])), 1) for i in range(0, len(mono) - sr + 1, sr)]
report = {
    "file": src,
    "format": info.format,
    "subtype": info.subtype,
    "sample_rate": info.samplerate,
    "channels": info.channels,
    "seconds": round(info.frames / info.samplerate, 3),
    "peak_dbfs": round(db(np.abs(x).max()), 2),
    "rms_dbfs": round(db(rms(mono)), 2),
    "lead_silence_s": round(silence(mono), 3),
    "trail_silence_s": round(silence(mono, from_end=True), 3),
    "end_50ms_rms_db": round(db(rms(mono[-w:])), 1),
    "start_50ms_rms_db": round(db(rms(mono[:w])), 1),
    "end_50ms_centroid_hz": round(centroid(mono[-w:])),
    "start_50ms_centroid_hz": round(centroid(mono[:w])),
    "seam_jump": round(seam, 4),
    "typical_step_p99": round(float(np.percentile(steps, 99)), 4),
    "per_second_rms_db": sec,
    "quiet_seconds_below_-40db": sum(1 for v in sec if v < -40),
}
# Loop version: trim edge silence, then fold the last `fade` seconds over the first with an equal-power crossfade.
a = int(report["lead_silence_s"] * sr)
b = len(x) - int(report["trail_silence_s"] * sr)
y = x[a:b]
n = int(fade * sr)
if len(y) > 4 * n:
    t = np.linspace(0, np.pi / 2, n)[:, None]
    head = y[:n] * np.sin(t) + y[-n:] * np.cos(t)
    loop = np.concatenate([head, y[n:-n]])
    sf.write(dst, loop, sr, subtype="PCM_16")
    report["loop_file"] = dst
    report["loop_seconds"] = round(len(loop) / sr, 3)
    report["loop_seam_jump"] = round(float(np.abs(loop[0] - loop[-1]).max()), 4)
print(json.dumps(report))
