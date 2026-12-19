"""A new app instance must recognise a reconstruction process left behind by a crashed one.

These use CPU-only stand-in processes. Recovering a real GPU job is not covered.
"""

import os
import subprocess
import sys
import time
from pathlib import Path

import psutil
import pytest
from test_recovery import capture

import photosplat
from photosplat.pipeline import Pipeline, Queue, worker_alive, worker_identity
from photosplat.runtime import Runtime
from photosplat.store import RunConflictError, Store

# Start one stage the way the worker does, through the real runtime.sh. Its
# "probe" route only execs the given command, so no GPU tools are needed.
APP = """
import sys
from pathlib import Path
from photosplat.pipeline import Pipeline
from photosplat.runtime import Runtime
from photosplat.store import Store

store = Store(Path(sys.argv[1]))
runtime = Runtime({"mode": "native"})
command = runtime.command("probe", [sys.executable, "-c", "import time; time.sleep(60)"])
store.update("runs", sys.argv[2], status="running")
Pipeline(store, runtime).execute(sys.argv[2], "train", command)
"""


def wait_for(condition, seconds=10):
    deadline = time.monotonic() + seconds
    while not condition() and time.monotonic() < deadline:
        time.sleep(0.05)
    return condition()


@pytest.fixture
def sleeper():
    """A stand-in for a worker, with nothing in its command line to identify it."""
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    yield child
    child.kill()
    child.wait()


def left_running(tmp_path, pid, recorded):
    store = Store(tmp_path)
    scene = capture(store)
    run = store.create_run(scene["id"], {})
    store.update("runs", run["id"], status="running", pid=pid, worker=recorded)
    return store, scene, run["id"]


def recover(store, run_id):
    queue = Queue(store, Runtime)
    queue.start()
    assert wait_for(lambda: store.get("runs", run_id).get("error"))
    return queue


def test_each_stage_records_the_identity_of_its_process(tmp_path):
    store = Store(tmp_path)
    run = store.create_run(capture(store)["id"], {})
    Pipeline(store, Runtime()).execute(run["id"], "train", [sys.executable, "-c", "pass"])
    saved = store.get("runs", run["id"])
    assert saved["worker"]["pid"] == saved["pid"] and saved["worker"]["created"]


def test_tool_that_exits_at_once_still_reports_its_own_failure(tmp_path, monkeypatch):
    store = Store(tmp_path)
    run = store.create_run(capture(store)["id"], {})

    def gone(pid):
        raise psutil.NoSuchProcess(pid)

    # Windows raises this for a process that exits before it can be identified.
    monkeypatch.setattr("photosplat.pipeline.worker_identity", gone)
    command = [sys.executable, "-c", "raise SystemExit('tool said no')"]
    with pytest.raises(RuntimeError, match="tool said no"):
        Pipeline(store, Runtime()).execute(run["id"], "train", command)


def test_recorded_worker_keeps_the_run_reserved_until_stopped(tmp_path, sleeper):
    store, scene, run_id = left_running(tmp_path, sleeper.pid, worker_identity(sleeper.pid))
    queue = recover(store, run_id)
    try:
        assert "previous worker is still active" in store.get("runs", run_id)["error"]
        assert store.get("runs", run_id)["status"] == "running" and sleeper.poll() is None
        with pytest.raises(RunConflictError):
            store.create_run(scene["id"], {})
        store.stop_run(run_id)
        assert wait_for(lambda: store.get("runs", run_id)["status"] == "interrupted")
        assert sleeper.wait(timeout=5) is not None
    finally:
        queue.close()


def test_reused_pid_is_neither_waited_for_nor_terminated(tmp_path, sleeper):
    earlier = worker_identity(sleeper.pid)
    earlier["created"] -= 30
    store, _, run_id = left_running(tmp_path, sleeper.pid, earlier)
    store.stop_run(run_id)
    queue = recover(store, run_id)
    try:
        assert store.get("runs", run_id)["status"] == "interrupted"
        assert sleeper.poll() is None
    finally:
        queue.close()


def test_exited_worker_leaves_a_stale_record_that_is_released(tmp_path, sleeper):
    recorded = worker_identity(sleeper.pid)
    sleeper.kill()
    sleeper.wait()
    store, scene, run_id = left_running(tmp_path, sleeper.pid, recorded)
    queue = recover(store, run_id)
    try:
        assert store.get("runs", run_id)["status"] == "interrupted"
        store.create_run(scene["id"], {})
    finally:
        queue.close()


def test_unverifiable_process_is_not_treated_as_ended(monkeypatch, sleeper):
    recorded = worker_identity(sleeper.pid)

    def denied(pid):
        raise psutil.AccessDenied(pid)

    monkeypatch.setattr("photosplat.pipeline.worker_identity", denied)
    assert worker_alive(recorded)


@pytest.mark.skipif(sys.platform != "linux", reason="Linux derives process times from the wall clock")
def test_worker_is_still_recognised_after_the_system_clock_moves(monkeypatch, sleeper):
    recorded = worker_identity(sleeper.pid)
    wall_clock = psutil.Process(sleeper.pid).create_time()
    boot = psutil.boot_time()
    monkeypatch.setattr("psutil._pslinux.boot_time", lambda: boot + 3600)
    assert psutil.Process(sleeper.pid).create_time() != wall_clock
    assert worker_alive(recorded)


@pytest.mark.skipif(sys.platform != "linux", reason="runtime.sh runs natively only on Linux")
def test_worker_that_replaced_runtime_sh_survives_an_app_crash(tmp_path):
    store = Store(tmp_path)
    scene = capture(store)
    run = store.create_run(scene["id"], {})
    env = {**os.environ, "PYTHONPATH": str(Path(photosplat.__file__).parents[1])}
    app = subprocess.Popen([sys.executable, "-c", APP, str(tmp_path), run["id"]], env=env)
    worker = None
    queue = Queue(store, Runtime)
    try:
        assert wait_for(lambda: store.get("runs", run["id"]).get("pid"))
        worker = psutil.Process(store.get("runs", run["id"])["pid"])

        def replaced_by_exec():
            # Before exec, bash already carries the final command among its arguments.
            line = " ".join(worker.cmdline())
            return "time.sleep(60)" in line and "runtime.sh" not in line

        assert wait_for(replaced_by_exec)
        app.kill()
        app.wait()
        assert worker.is_running()

        queue.start()
        assert wait_for(lambda: store.get("runs", run["id"]).get("error"))
        saved = store.get("runs", run["id"])
        assert saved["status"] == "running", saved["error"]
        assert "previous worker is still active" in saved["error"]
        assert worker.is_running()
        with pytest.raises(RunConflictError):
            store.create_run(scene["id"], {})

        store.stop_run(run["id"])
        assert wait_for(lambda: store.get("runs", run["id"])["status"] == "interrupted")
        assert not worker.is_running() or worker.status() == psutil.STATUS_ZOMBIE
    finally:
        queue.close()
        for process in (app, worker):
            try:
                if process:
                    process.kill()
            except psutil.NoSuchProcess:
                pass
        app.wait()
