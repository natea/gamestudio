"""Durable asset jobs. Each job has a caller-chosen id, so a repeated submit never generates twice."""
import json
import os
import re
import shutil
import threading
import time
import traceback
from pathlib import Path

from .provenance import KINDS

ACTIVE = ("queued", "running")
# Deepy can keep polishing for a long time. After this many minutes it is stopped and its latest generated file is used.
LIMIT_MINUTES = {"image": 8, "audio": 10, "3d": 15}
VALID_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$")


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class JobStore:
    most_loading_seconds = 3600  # time spent loading or downloading models that doesn't count
    least_seconds = 60  # a job always gets this long after a restart

    def __init__(self, root, get_deepy, read_settings, models_used, finishers, gpu=lambda: "unknown"):
        self.root, self.get_deepy = Path(root), get_deepy
        self.read_settings, self.models_used, self.finishers, self.gpu = read_settings, models_used, finishers, gpu
        (self.root / "jobs").mkdir(parents=True, exist_ok=True)
        self.lock, self.wake = threading.RLock(), threading.Event()
        self.jobs, self.running, self.deepy_job, self.stopping = {}, None, None, False
        for file in (self.root / "jobs").glob("*/job.json"):
            try:
                job = json.loads(file.read_text())
                self.jobs[job["id"]] = job
            except (ValueError, KeyError) as error:
                print(f"[Studio Bridge] Skipped unreadable job {file}: {error}")
        for job in self.jobs.values():
            if job["state"] == "running":  # WanGP stopped mid-job: continue the same Deepy session
                job["state"], job["resume"] = "queued", True
                self.note(job, "WanGP restarted; continuing this job")
        self.thread = threading.Thread(target=self._work, daemon=True, name="studio-bridge")

    def start(self):
        self.thread.start()

    def folder(self, job_id):
        return self.root / "jobs" / job_id

    def save(self, job):
        with self.lock:
            folder = self.folder(job["id"])
            folder.mkdir(parents=True, exist_ok=True)
            temporary = folder / "job.json.tmp"
            with open(temporary, "w") as file:
                json.dump(job, file, indent=1)
                file.flush()
                os.fsync(file.fileno())  # a power cut must not leave an empty record
            os.replace(temporary, folder / "job.json")

    def note(self, job, text, progress=None):
        with self.lock:
            job["progress"] = {"text": str(text)[:300], "percent": progress}
            events = job["events"]
            if not events or events[-1]["text"] != job["progress"]["text"]:
                events.append({"n": events[-1]["n"] + 1 if events else 1, "at": now(), "text": job["progress"]["text"]})
                del events[:-200]
                self.save(job)

    def submit(self, request):
        job_id, project = str(request.get("id", "")), str(request.get("project", ""))
        if not VALID_ID.match(job_id) or not VALID_ID.match(project):
            raise ValueError("id and project must be letters, numbers, - or _.")
        if not str(request.get("prompt", "")).strip():
            raise ValueError("prompt is required.")
        if request.get("expect") not in ("image", "audio", "3d"):
            raise ValueError("expect must be image, audio or 3d.")
        with self.lock:
            if job_id in self.jobs:
                return self.jobs[job_id], False
            job = {"id": job_id, "project": project, "prompt": request["prompt"], "instructions": str(request.get("instructions", "")),
                   "expect": request["expect"], "finish": dict(request.get("finish") or {}),
                   "limit_minutes": min(60, max(1, float(request.get("limit_minutes") or LIMIT_MINUTES[request["expect"]]))), "media": [], "state": "queued", "resume": False,
                   "attempts": 0, "created": now(), "started": None, "ended": None, "seconds": 0, "gpu": self.gpu(), "error": None,
                   "reply": "", "files": [], "result": None, "progress": None, "events": []}
            media = self.folder(job_id) / "media"
            for index, item in enumerate(request.get("media") or []):
                import base64
                suffix = Path(str(item.get("name", ""))).suffix.lower()
                if suffix not in KINDS:
                    raise ValueError(f"Unsupported reference file type {suffix or '(none)'}.")
                media.mkdir(parents=True, exist_ok=True)
                path = media / f"{index}{suffix}"
                path.write_bytes(base64.b64decode(item["data"], validate=True))
                job["media"].append({"path": str(path), "title": str(item.get("title") or f"reference {index + 1}")})
            self.jobs[job_id] = job
            self.save(job)
        self.wake.set()
        return job, True

    def cancel(self, job_id):
        with self.lock:
            job = self.jobs[job_id]
            if job["state"] not in ACTIVE:
                return job
            job["cancel"] = True
            if self.running != job_id:
                job["state"], job["ended"] = "cancelled", now()
            elif self.deepy_job is not None:
                self.deepy_job.cancel()
            self.save(job)
            return job

    def public(self, job):
        with self.lock:
            hidden = ("media", "instructions", "resume", "cancel")
            shown = {key: value for key, value in job.items() if key not in hidden}
            shown["files"] = [{key: value for key, value in file.items() if key != "path"} for file in job["files"]]
            return json.loads(json.dumps(shown))

    def file(self, job_id, index):
        path = self.folder(job_id) / "files" / self.jobs[job_id]["files"][index]["name"]
        return path

    def busy(self):
        with self.lock:
            return sum(job["state"] in ACTIVE for job in self.jobs.values())

    def _work(self):
        while not self.stopping:
            with self.lock:
                waiting = sorted((job for job in self.jobs.values() if job["state"] == "queued"), key=lambda job: (not job["resume"], job["created"]))
                job = waiting[0] if waiting else None
                if job is not None:
                    self.running = job["id"]
            if job is None:
                self.wake.wait(2)
                self.wake.clear()
                continue
            began = time.monotonic()
            before = job["seconds"]
            try:
                self._run(job, began, before)
            except Exception as error:
                traceback.print_exc()
                job["state"], job["error"] = "failed", str(error) or type(error).__name__
            with self.lock:
                self.running = self.deepy_job = None
                if job["state"] != "queued":
                    if job.get("cancel") and job["state"] != "ready":
                        job["state"], job["error"] = "cancelled", None
                    job["ended"] = now()
                job["seconds"] = round(before + time.monotonic() - began, 1)
                self.save(job)

    def _run(self, job, began, before):
        deepy = self.get_deepy()
        reason = deepy.unavailable_reason
        if reason:
            raise RuntimeError(reason)
        resumed = job["resume"]
        job.update(state="running", resume=False, attempts=job["attempts"] + 1, started=job["started"] or now())
        self.save(job)
        prompt = job["prompt"]
        if resumed:
            prompt = ("WanGP restarted while you worked on the request below. Check what is already finished in this workspace, do not repeat it, "
                      "and complete only what is missing.\n\n" + prompt)
        media = [{"path": item["path"], "reference_title": item["title"]} for item in job["media"]]
        # One conversation per job. In a shared one Deepy kept repeating an earlier model choice against its instructions.
        session = self.folder(job["id"]) / "session"
        with deepy.run(prompt, media=media, session_dir=str(session), title=f"Studio {job['project']} {job['id']}", instructions=job["instructions"]) as running:
            with self.lock:
                self.deepy_job = running
                if job.get("cancel"):
                    running.cancel()
            saved, timed_out, over = time.monotonic(), [], threading.Event()

            def watch():
                """End the job when its working time is used up. The first use of a model can download 20 GB, which isn't Deepy's doing."""
                left = max(self.least_seconds, job.get("limit_minutes", 60) * 60 - job.get("worked", 0))
                loading = self.most_loading_seconds
                step = min(1, self.least_seconds / 4) or 0.01
                while not over.wait(step):
                    text = (job["progress"] or {}).get("text", "")
                    if text.startswith(("Loading", "Downloading")) and loading > 0:
                        loading -= step
                    else:
                        left -= step
                        job["worked"] = job.get("worked", 0) + step
                    if left <= 0:
                        timed_out.append(True)
                        running.cancel()
                        return

            threading.Thread(target=watch, daemon=True).start()
            try:
                for event in running.events():
                    if event.kind == "output":
                        self._keep(job, event.data)
                    elif event.kind == "progress" and event.data is not None:
                        percent = getattr(event.data, "progress", None)
                        with self.lock:
                            job["progress"] = {"text": str(getattr(event.data, "status", "") or "Working"), "percent": percent}
                    elif event.kind == "status" and event.data:
                        self.note(job, event.data.get("text", ""))
                    if time.monotonic() - saved > 5:
                        saved = time.monotonic()
                        job["seconds"] = round(before + saved - began, 1)
                        self.save(job)
                result = running.result()
            finally:
                over.set()
            job["reply"] = (result.reply or "")[:4000]
            for output in result.outputs:  # an edited file can change after its first event
                self._keep(job, output)
        with self.lock:
            self.deepy_job = None
        if job.get("cancel"):
            job["state"] = "cancelled"
            return
        if result.status == "cancelled" and not timed_out:  # nobody asked for it: Deepy reports its own crashes this way
            raise RuntimeError(result.error or job["reply"][:600] or "Deepy stopped before it finished.")
        if timed_out:
            if not self._made(job):
                raise RuntimeError(f"Deepy reached the {job['limit_minutes']:g} minute limit without finishing a file.")
            self.note(job, "Time limit reached; using the latest finished file")
        if result.status == "error" and not timed_out:
            raise RuntimeError(result.error or "Deepy stopped with an error.")
        self._finish(job, deepy)

    def _keep(self, job, output):
        """Copy an output out of Deepy's workspace at once, with the models that made it."""
        source = Path(output["path"])
        kind = KINDS.get(source.suffix.lower())
        if kind is None or not source.is_file():
            return
        with self.lock:
            entry = next((file for file in job["files"] if file.get("path") == str(source)), None)
            stamp = [source.stat().st_size, source.stat().st_mtime_ns]
            if entry is not None and entry["stamp"] == stamp:
                return
            files = self.folder(job["id"]) / "files"
            files.mkdir(parents=True, exist_ok=True)
            if entry is None:
                entry = {"index": len(job["files"]), "path": str(source), "kind": kind, "name": f"{len(job['files'])}{source.suffix.lower()}"}
                job["files"].append(entry)
            shutil.copyfile(source, files / entry["name"])
            settings = self.read_settings(source)
            entry.update(stamp=stamp, size=stamp[0], label=source.name, models=self.models_used(settings), seconds=(settings or {}).get("generation_time"),
                         prompt=(settings or {}).get("alt_prompt") or (settings or {}).get("prompt"), seed=(settings or {}).get("seed"), steps=[])
            self.save(job)

    @staticmethod
    def _made(job):
        """Files of the wanted kind. Ones a model generated come before ones Deepy wrote with its own code."""
        wanted = [file for file in job["files"] if file["kind"] == job["expect"]]
        return [file for file in wanted if not file["models"] or file["models"][0]["model"] != "Deepy"] or wanted

    def _finish(self, job, deepy):
        wanted = self._made(job)
        if not wanted:
            raise RuntimeError(f"Deepy finished without making a file of type {job['expect']}. It said: {job['reply'][:600] or '(nothing)'}")
        final, folder = wanted[-1], self.folder(job["id"]) / "files"
        for name, options in job["finish"].items():
            if name not in self.finishers:
                raise RuntimeError(f"Unknown finishing step {name}.")
            self.note(job, {"cutout": "Removing the background", "audio": "Evening out the sound", "resize": "Resizing"}.get(name, name))
            step, suffix, needs_gpu = self.finishers[name]
            options = dict(options) if isinstance(options, dict) else {}
            entry = {"index": len(job["files"]), "kind": final["kind"], "name": f"{len(job['files'])}{options.pop('format', None) or suffix or Path(final['name']).suffix}",
                     "label": name, "seconds": None, "prompt": final["prompt"], "seed": final["seed"]}
            source, target = folder / final["name"], folder / entry["name"]
            if needs_gpu:
                with deepy.turn(lambda: bool(job.get("cancel"))):
                    if job.get("cancel"):
                        job["state"] = "cancelled"
                        return
                    deepy.acquire_gpu("studio_bridge", "Studio Bridge")
                    try:
                        added = step(source, target, **options)
                    finally:
                        deepy.release_gpu("studio_bridge", "Studio Bridge")
            else:
                added = step(source, target, **options)
            # Unknown stays unknown: a finishing step never hides a missing record.
            entry.update(size=target.stat().st_size, models=final["models"] + added if final["models"] else [], steps=final["steps"] + [name])
            job["files"].append(entry)
            final = entry
        related = []
        if job["expect"] == "3d":  # the reference picture's models belong to the 3D model's record
            for file in job["files"]:
                if file["kind"] == "image" and file["models"]:
                    related += [{**model, "role": f"reference image {model['role']}"} for model in file["models"]]
            if not related:
                related = [{"role": "reference image", "model": "unknown-reference-image"}]
        models = []
        for model in final["models"] + (related if final["models"] else []):
            if model not in models:
                models.append(model)
        job["result"] = {"file": final["index"], "models": models}
        job["state"] = "ready"
        self.note(job, "Ready", 100)
