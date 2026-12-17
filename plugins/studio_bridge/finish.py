"""Finishing steps Deepy Prime cannot do itself: transparent cutouts and tidy audio."""
import shutil
import subprocess
from pathlib import Path


def cutout(source, target):
    import numpy as np
    from PIL import Image
    from pymatting import estimate_foreground_ml
    from preprocessing.rembg.assets import OBJECT_MODEL
    from preprocessing.rembg.native import NativeSession, remove
    session = NativeSession(OBJECT_MODEL)
    if session.model_name != OBJECT_MODEL:
        raise RuntimeError(f"Background removal would use {session.model_name}, not {OBJECT_MODEL}.")
    image = Image.open(source).convert("RGB")
    mask = remove(image, session=session, only_mask=True)
    alpha = np.asarray(mask) / 255.0
    # Recover the sprite's own edge colors, so the old background leaves no pale rim.
    colors = estimate_foreground_ml(np.asarray(image) / 255.0, alpha)
    box = mask.point(lambda value: 255 if value > 8 else 0).getbbox()
    if box is None:
        raise RuntimeError("Background removal found no subject in the picture.")
    Image.fromarray((np.dstack((colors, alpha)) * 255).clip(0, 255).astype(np.uint8)).crop(box).save(target)
    return [{"role": "background removal", "model": OBJECT_MODEL}]


def resize(source, target, longest):
    from PIL import Image
    image = Image.open(source)
    image.thumbnail((longest, longest), Image.Resampling.LANCZOS)
    if Path(target).suffix.lower() in (".jpg", ".jpeg"):
        image = image.convert("RGB")
    image.save(target)
    return []


def tidy_audio(source, target, trim=True, peak_db=-3.0):
    """Cut silence at both ends, bring the peak to peak_db, and write the target's format."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is needed to finish audio.")
    edge = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02"
    cut = f"{edge},areverse,{edge},areverse" if trim else "anull"
    probe = subprocess.run([ffmpeg, "-hide_banner", "-i", str(source), "-af", cut + ",volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    peak = next((float(line.split("max_volume:")[1].split("dB")[0]) for line in probe.splitlines() if "max_volume:" in line), None)
    if peak is None or peak < -60:
        raise RuntimeError("The sound is silent.")
    codec = ["-c:a", "libvorbis", "-q:a", "5"] if Path(target).suffix == ".ogg" else []
    subprocess.run([ffmpeg, "-v", "error", "-y", "-i", str(source), "-af", f"{cut},volume={peak_db - peak:.2f}dB", *codec, str(target)], check=True)
    return []
