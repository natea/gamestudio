"""Names every model behind a WanGP output, from the settings WanGP saves inside the file."""
from pathlib import Path

KINDS = {".png": "image", ".jpg": "image", ".jpeg": "image", ".webp": "image", ".glb": "3d",
         ".wav": "audio", ".mp3": "audio", ".flac": "audio", ".ogg": "audio", ".mp4": "video"}
# Settings fields that name a second model which changed the output.
STEPS = {"temporal_upsampling": "texturing", "spatial_upsampling": "upscaling", "postprocess_audio": "audio processing",
         "replace_voice_method": "voice replacement"}


def read_settings(path):
    """WanGP's saved settings, or None when the file carries none."""
    kind = KINDS.get(Path(path).suffix.lower())
    try:
        if kind == "3d":
            from shared.utils.mesh_outputs import read_mesh_metadata as read
        elif kind == "audio":
            from shared.utils.audio_metadata import read_audio_metadata as read
        elif kind == "image":
            from shared.utils.audio_video import read_image_metadata as read
        else:
            return None
        found = read(str(path))
    except Exception as error:
        print(f"[Studio Bridge] Could not read settings of {path}: {error}")
        return None
    return found if isinstance(found, dict) and found.get("model_type") else None


def models_used(settings):
    """[{role, model}] for one output. Empty means the models are unknown."""
    if not settings or not settings.get("model_type"):
        return []
    model = str(settings["model_type"])
    used = [{"role": "generation", "model": model, "weights": str(settings.get("model_filename") or "").rsplit("/", 1)[-1]}]
    for field, role in STEPS.items():
        value = settings.get(field)
        for name in value if isinstance(value, list) else [value]:
            if name:
                used.append({"role": role, "model": str(name)})
    for lora in settings.get("activated_loras") or []:
        used.append({"role": "lora", "model": f"lora:{str(lora).rsplit('/', 1)[-1]}"})
    if model.startswith("trellis2"):
        used.append({"role": "image encoder", "model": "dinov3"})
        if settings.get("remove_background_images_ref"):
            used.append({"role": "background removal", "model": "birefnet-general"})  # TRELLIS.2 always uses this one
    elif settings.get("remove_background_images_ref") and settings.get("image_refs"):
        used.append({"role": "background removal", "model": "unknown-background-removal"})
    return used
