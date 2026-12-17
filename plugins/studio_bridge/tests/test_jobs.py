"""Run from the plugins folder: python3 -m unittest studio_bridge.tests.test_jobs"""
import contextlib
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace as NS

from studio_bridge.jobs import JobStore
from studio_bridge.provenance import models_used


class FakeDeepy:
    unavailable_reason = ""

    def __init__(self, folder, hang=False, outputs=("a.jpg",), says="Thinking", crash=""):
        self.crash = crash
        self.folder, self.hang, self.outputs, self.prompts, self.says, self.sessions = Path(folder), hang, outputs, [], says, []

    def run(self, prompt, **options):
        self.prompts.append(prompt)
        self.sessions.append(options["session_dir"])
        stop, paths = threading.Event(), []
        for name in self.outputs:
            path = self.folder / name
            path.write_bytes(b"data")
            paths.append({"path": str(path)})

        def events():
            yield NS(kind="status", data={"text": self.says})
            for path in paths:
                yield NS(kind="output", data=path)
            while self.hang and not stop.is_set():
                time.sleep(0.01)

        job = NS(events=events, cancel=stop.set, result=lambda: NS(status="cancelled" if stop.is_set() or self.crash else "done", reply=self.crash or "ok", outputs=paths, error=None))
        return contextlib.nullcontext(job)

    @contextlib.contextmanager
    def turn(self, cancelled):
        yield

    def acquire_gpu(self, *_):
        pass

    release_gpu = acquire_gpu


def settings(path):
    return {"model_type": "trellis2_shape", "temporal_upsampling": "trellis2_texture", "remove_background_images_ref": 1} if str(path).endswith(".glb") else {"model_type": "z_image"}


def copy(source, target):
    target.write_bytes(source.read_bytes())
    return [{"role": "background removal", "model": "birefnet-general"}]


class Jobs(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def store(self, deepy, read=settings):
        store = JobStore(self.tmp / "store", lambda: deepy, read, models_used, {"cutout": (copy, ".png", True)})
        store.start()
        self.addCleanup(lambda: setattr(store, "stopping", True))
        return store

    def wait(self, store, job_id, *states):
        for _ in range(500):
            if store.jobs[job_id]["state"] in states:
                return store.public(store.jobs[job_id])
            time.sleep(0.01)
        self.fail(f"still {store.jobs[job_id]['state']}")

    def request(self, job_id="j1", **extra):
        return {"id": job_id, "project": "p1", "prompt": "a fox", "expect": "image", **extra}

    def test_repeated_submit_returns_the_original(self):
        deepy = FakeDeepy(self.tmp)
        store = self.store(deepy)
        self.assertTrue(store.submit(self.request())[1])
        self.wait(store, "j1", "ready")
        self.assertFalse(store.submit(self.request())[1])
        time.sleep(0.05)
        self.assertEqual(len(deepy.prompts), 1)

    def test_restart_continues_the_job(self):
        first_deepy = FakeDeepy(self.tmp, hang=True)
        first = self.store(first_deepy)
        first.submit(self.request())
        self.wait(first, "j1", "running")
        time.sleep(0.05)
        second_deepy = FakeDeepy(self.tmp)
        second = self.store(second_deepy)
        done = self.wait(second, "j1", "ready")
        self.assertEqual(done["attempts"], 2)
        self.assertIn("do not repeat", second_deepy.prompts[0])
        self.assertEqual(second_deepy.sessions, first_deepy.sessions)

    def test_each_job_has_its_own_conversation(self):
        deepy = FakeDeepy(self.tmp)
        store = self.store(deepy)
        for job_id in ("j1", "j2"):
            store.submit(self.request(job_id))
            self.wait(store, job_id, "ready")
        self.assertEqual(len(set(deepy.sessions)), 2)

    def test_cancel(self):
        store = self.store(FakeDeepy(self.tmp, hang=True))
        store.submit(self.request())
        store.submit(self.request("j2"))
        self.wait(store, "j1", "running")
        store.cancel("j2")
        self.assertEqual(store.jobs["j2"]["state"], "cancelled")
        store.cancel("j1")
        self.wait(store, "j1", "cancelled")

    def test_3d_names_every_model(self):
        store = self.store(FakeDeepy(self.tmp, outputs=("a.jpg", "b.glb")))
        store.submit(self.request(expect="3d"))
        models = {m["model"] for m in self.wait(store, "j1", "ready")["result"]["models"]}
        self.assertEqual(models, {"z_image", "trellis2_shape", "trellis2_texture", "birefnet-general", "dinov3"})

    def test_cutout_is_recorded(self):
        store = self.store(FakeDeepy(self.tmp))
        store.submit(self.request(finish={"cutout": True}))
        job = self.wait(store, "j1", "ready")
        self.assertEqual(job["files"][job["result"]["file"]]["steps"], ["cutout"])
        self.assertIn("birefnet-general", [m["model"] for m in job["result"]["models"]])

    def test_unknown_models_stay_unknown(self):
        store = self.store(FakeDeepy(self.tmp), read=lambda path: None)
        store.submit(self.request(finish={"cutout": True}))
        self.assertEqual(self.wait(store, "j1", "ready")["result"]["models"], [])

    def test_time_limit_uses_the_latest_generated_file(self):
        read = lambda path: {"model_type": "Deepy"} if "own" in str(path) else settings(path)
        store = self.store(FakeDeepy(self.tmp, hang=True, outputs=("a.jpg", "b.glb", "own.glb")), read=read)
        store.least_seconds = 0.2
        store.submit(self.request(expect="3d"))
        store.jobs["j1"]["limit_minutes"] = 0
        job = self.wait(store, "j1", "ready")
        self.assertEqual(job["result"]["file"], 1)

    def test_time_limit_without_a_file_fails(self):
        store = self.store(FakeDeepy(self.tmp, hang=True, outputs=()))
        store.least_seconds = 0.2
        store.submit(self.request())
        store.jobs["j1"]["limit_minutes"] = 0
        self.assertIn("limit", self.wait(store, "j1", "failed")["error"])

    def test_loading_models_does_not_use_up_the_time_limit(self):
        deepy = FakeDeepy(self.tmp, hang=True, outputs=(), says="Loading - Preparing Models")
        store = self.store(deepy)
        store.least_seconds, store.most_loading_seconds = 0.1, 0.6
        store.submit(self.request())
        store.jobs["j1"]["limit_minutes"] = 0
        time.sleep(0.4)
        self.assertEqual(store.jobs["j1"]["state"], "running")
        # A download that never ends is still stopped.
        self.assertIn("limit", self.wait(store, "j1", "failed")["error"])

    def test_a_crash_is_a_failure_not_a_cancel(self):
        store = self.store(FakeDeepy(self.tmp, crash="Assistant crashed: out of memory"))
        store.submit(self.request())
        self.assertIn("out of memory", self.wait(store, "j1", "failed", "cancelled")["error"])

    def test_missing_output_fails_with_the_reply(self):
        store = self.store(FakeDeepy(self.tmp, outputs=()))
        store.submit(self.request())
        self.assertIn("It said: ok", self.wait(store, "j1", "failed")["error"])

    def test_rejects_paths_as_ids(self):
        with self.assertRaises(ValueError):
            self.store(FakeDeepy(self.tmp)).submit(self.request("../x"))


if __name__ == "__main__":
    unittest.main()
