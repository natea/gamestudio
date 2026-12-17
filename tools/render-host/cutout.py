"""Make transparent sprites with WanGP's BiRefNet (MIT). Run from the WanGP folder: python cutout.py out_dir picture..."""
import os, sys
sys.path.insert(0, os.getcwd())
from pathlib import Path
import numpy as np
from PIL import Image
from preprocessing.rembg.assets import OBJECT_MODEL
from preprocessing.rembg.native import NativeSession, remove
from pymatting import estimate_foreground_ml

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
session = NativeSession(OBJECT_MODEL)
assert session.model_name == OBJECT_MODEL
for name in sys.argv[2:]:
    image = Image.open(name).convert("RGB")
    mask = remove(image, session=session, only_mask=True)
    alpha = np.asarray(mask) / 255.0
    # Recover the sprite's own edge colors, so the old background leaves no pale rim.
    colors = estimate_foreground_ml(np.asarray(image) / 255.0, alpha)
    cut = Image.fromarray((np.dstack((colors, alpha)) * 255).clip(0, 255).astype(np.uint8), "RGBA")
    box = mask.point(lambda v: 255 if v > 8 else 0).getbbox()
    cut.crop(box).save(out / (Path(name).stem.replace("-raw", "") + ".png"))
    print(name, OBJECT_MODEL, "cropped to", box, flush=True)
