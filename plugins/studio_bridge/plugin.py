"""WanGP plugin that runs Game Studio asset jobs through Deepy Prime."""
import os
import shutil
import subprocess
import sys
import threading
import traceback
from pathlib import Path

from shared.utils.plugins import WAN2GPPlugin

from .diagnose import gpu_idle, record
from .finish import cutout, resize, tidy_audio
from .jobs import JobStore
from .provenance import models_used, read_settings

VERSION = "0.2.0"
TEMPLATE = "Studio TRELLIS.2 + TRELLIS.2 Texture.json"


def gpu_name():
    try:
        return subprocess.run(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"], capture_output=True, text=True, timeout=10).stdout.splitlines()[0].strip()
    except (OSError, IndexError, subprocess.TimeoutExpired):
        return "unknown"


def restart():
    """Restart WanGP the way its own Restart button does. False when this WanGP version has no such restart."""
    try:
        from installation.restart import request_restart
    except ImportError:
        return False
    # Saving the user's queue can block on whatever is stuck, so the process ends after this long regardless. 42 asks WanGP's launcher for a new start.
    fallback = threading.Timer(20, lambda: os._exit(42))
    fallback.daemon = True
    fallback.start()
    try:
        getattr(sys.modules.get("__main__"), "restart_application", request_restart)()
    except Exception:
        traceback.print_exc()
        request_restart()
    return True


class StudioBridgePlugin(WAN2GPPlugin):
    def __init__(self):
        super().__init__()
        self.name = "Studio Bridge"
        self.version = VERSION
        self.description = "Runs asset jobs for Game Studio through Deepy Prime."

    def setup_ui(self):
        # Deepy's bundled 3D templates use texturing models that can't be sold, so add one that can.
        target = Path("shared/deepy/settings/gen_3d") / TEMPLATE
        if target.parent.is_dir() and not target.exists():
            shutil.copyfile(Path(__file__).with_name(TEMPLATE), target)
        self.register_web_app("/studio_bridge", self.create_web_app)

    def health(self):
        main = sys.modules.get("__main__")
        state = {"bridge": VERSION, "wangp": str(getattr(main, "WanGP_version", "unknown")), "gpu": self.gpu, "ready": False, "reason": "", "jobs": self.store.busy()}
        try:
            deepy = self.deepy
            state["deepy"] = deepy.deepy_type
            if deepy.deepy_type != "prime":
                state["reason"] = "Set Deepy to Deepy Prime in WanGP: Configuration > Deepy / Prompt Enhancer."
            else:
                state["reason"] = deepy.unavailable_reason
        except RuntimeError as error:
            state["reason"] = str(error)
        state["reason"] = self.store.stuck or state["reason"]
        state["ready"] = not state["reason"]
        return state

    def create_web_app(self):
        from fastapi import FastAPI, HTTPException, Request
        from fastapi.responses import FileResponse

        self.gpu = gpu_name()
        root = Path(os.environ.get("STUDIO_BRIDGE_DIR") or Path.home() / ".studio-bridge")
        finishers = {"cutout": (cutout, ".png", True), "resize": (resize, None, False), "audio": (tidy_audio, ".wav", False)}
        self.store = JobStore(root, lambda: self.deepy, read_settings, models_used, finishers, gpu=lambda: self.gpu,
                              gpu_idle=gpu_idle, restart=restart, record=record)
        self.store.start()
        app = FastAPI(title="Studio Bridge", docs_url=None, redoc_url=None, openapi_url=None)

        def find(job_id):
            if job_id not in self.store.jobs:
                raise HTTPException(404, "No such job.")
            return self.store.jobs[job_id]

        @app.get("/health")
        def health():
            return self.health()

        @app.post("/jobs")
        async def submit(request: Request):
            # A JSON content type forces a browser preflight, so other web pages cannot submit jobs.
            if not request.headers.get("content-type", "").startswith("application/json"):
                raise HTTPException(415, "Send JSON.")
            try:
                job, created = self.store.submit(await request.json())
            except (ValueError, KeyError, TypeError) as error:
                raise HTTPException(400, str(error))
            return {**self.store.public(job), "created_now": created}

        @app.get("/jobs/{job_id}")
        def status(job_id: str, after: int = 0):
            job = self.store.public(find(job_id))
            job["events"] = [event for event in job["events"] if event["n"] > after]
            return job

        @app.post("/jobs/{job_id}/cancel")
        def cancel(job_id: str, request: Request):
            if not request.headers.get("content-type", "").startswith("application/json"):
                raise HTTPException(415, "Send JSON.")
            find(job_id)
            return self.store.public(self.store.cancel(job_id))

        @app.get("/jobs/{job_id}/files/{index}")
        def download(job_id: str, index: int):
            if not 0 <= index < len(find(job_id)["files"]):
                raise HTTPException(404, "No such file.")
            return FileResponse(self.store.file(job_id, index))

        return app
