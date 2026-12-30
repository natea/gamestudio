"""What WanGP is doing when Deepy hangs: every Python thread's stack, and which threads are using the processor."""
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path


def gpu_idle():
    """True only when the GPU says so. If it can't be asked, assume it is working: the time limit still applies."""
    try:
        shown = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=10).stdout.split()
        return bool(shown) and all(int(value) <= 2 for value in shown)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return False


def _processor_time():
    """Clock ticks used so far by each thread of this process (Linux only)."""
    ticks = {}
    for stat in Path("/proc/self/task").glob("*/stat"):
        try:
            fields = stat.read_text().rsplit(")", 1)[1].split()
            ticks[int(stat.parent.name)] = int(fields[11]) + int(fields[12])
        except (OSError, IndexError, ValueError):
            continue
    return ticks


def _stacks():
    threads = {thread.ident: thread for thread in threading.enumerate()}
    for ident, frame in sys._current_frames().items():
        thread = threads.get(ident)
        yield getattr(thread, "native_id", None), getattr(thread, "name", "?"), "".join(traceback.format_stack(frame))


def record(path, about):
    before = _processor_time()
    time.sleep(1)
    used = {thread: ticks - before.get(thread, 0) for thread, ticks in _processor_time().items()}
    lines = [about, "", "Busiest threads (ticks in one second, 100 is a full core):"]
    lines += [f"  {thread}: {ticks}" for thread, ticks in sorted(used.items(), key=lambda item: -item[1])[:5]]
    for native, name, stack in sorted(_stacks(), key=lambda item: -used.get(item[0], 0)):
        lines += ["", f"--- {name} (thread {native}, {used.get(native, 0)} ticks)", stack]
    Path(path).write_text("\n".join(lines))
