"""Use real CPU child processes to check task ownership across server restarts."""

import json
import os
import subprocess
import sys
import time

import psutil
import pytest
from fastapi.testclient import TestClient

from photosplat.app import create_app
from photosplat.background import Tasks, alive, process_identity, process_state, supervise, task_path
from photosplat.store import RunConflictError, Store, identity, read, write


def wait_for(predicate, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.05)
    raise AssertionError("The test process did not reach the expected state.")


def sleeper(ready):
    return [
        sys.executable,
        "-c",
        f"from pathlib import Path; import time; Path({str(ready)!r}).write_text('ready'); time.sleep(40)",
    ]


@pytest.mark.parametrize("reserved", [False, True])
def test_shutdown_stops_owned_task_and_its_child_before_releasing_workspace(tmp_path, reserved):
    app = create_app(tmp_path, worker=False)
    store = app.state.services.store
    tasks = app.state.services.tasks
    ready = tmp_path / "ready"
    lease = store.compute_lease() if reserved else None
    if lease:
        lease.acquire()
    process, task_id = tasks.start("setup", sleeper(ready), tmp_path / "setup.log", lease=lease)
    try:
        assert Store(tmp_path).compute_busy()  # Includes the supervisor handoff.
        with pytest.raises(RunConflictError):
            Store(tmp_path).require_idle()
        wait_for(ready.exists)
        child = read(task_path(store))["child"]
        with TestClient(app):
            pass  # Exiting the actual app lifespan must stop its owned task.
        process.wait(timeout=10)
        assert not alive(child)
        assert read(task_path(store))["state"] == "interrupted"
        assert not Store(tmp_path).compute_busy()
    finally:
        tasks.stop(task_id)
        process.wait(timeout=10)


def test_server_exit_keeps_child_supervised_and_restarted_app_can_stop_it(tmp_path):
    parent_script = tmp_path / "parent.py"
    ready = tmp_path / "ready"
    parent_script.write_text(
        "from pathlib import Path\nimport time\n"
        "from photosplat.background import Tasks\nfrom photosplat.store import Store\n"
        f"root=Path({str(tmp_path)!r})\n"
        f"process, task_id=Tasks(Store(root), root).start('setup', {sleeper(ready)!r}, root/'setup.log')\n"
        f"while not Path({str(ready)!r}).exists(): time.sleep(.05)\n"
        "print(task_id, flush=True)\n"
    )
    parent = subprocess.run([sys.executable, str(parent_script)], capture_output=True, text=True, timeout=15)
    assert parent.returncode == 0, parent.stderr
    store = Store(tmp_path)
    task = read(task_path(store))
    try:
        assert not alive(task["owner"])
        assert alive(task["supervisor"]) and alive(task["child"])
        assert Store(tmp_path).compute_busy()
        with TestClient(create_app(tmp_path, worker=False)) as client:
            state = client.get("/api/state").json()
            assert state["setup"]["state"] == "running"
            assert state["background"]["id"] == task["id"]
            assert client.post("/api/setup").status_code == 409
            assert client.post(f"/api/background/{task['id']}/stop").status_code == 200
            wait_for(lambda: not store.compute_busy())
        assert not alive(task["child"])
    finally:
        Tasks(store, tmp_path).stop(task["id"])
        wait_for(lambda: not alive(task["supervisor"]))


def test_timed_out_verification_invalidates_cached_success_and_stops_child(tmp_path):
    store = Store(tmp_path)
    tasks = Tasks(store, tmp_path)
    write(tmp_path / "diagnostics/verification.json", {"passed": True, "fingerprint": "old"})
    result = tasks.run(
        "verification",
        sleeper(tmp_path / "ready"),
        tmp_path / "check.log",
        timeout=0.3,
        fingerprint="new",
    )
    assert result.returncode == 1
    task = read(task_path(store))
    assert not alive(task["child"])
    assert not store.compute_busy()
    record = read(tmp_path / "diagnostics/verification.json")
    assert record["passed"] is False and record["fingerprint"] == "new"


def test_successful_verification_is_recorded_even_without_a_server_observer(tmp_path):
    store = Store(tmp_path)
    tasks = Tasks(store, tmp_path)
    report = tmp_path / "diagnostics/gpu-verification.json"
    command = [
        sys.executable,
        "-c",
        f"from pathlib import Path; p=Path({str(report)!r}); p.parent.mkdir(exist_ok=True); p.write_text('{{\"passed\":true}}')",
    ]
    assert tasks.run("verification", command, tmp_path / "check.log", fingerprint="current").returncode == 0
    cached = json.loads((tmp_path / "diagnostics/verification.json").read_text())
    assert cached["passed"] and cached["fingerprint"] == "current"
    assert not store.compute_busy()


def test_supervisor_requires_a_fresh_gpu_report(tmp_path):
    store = Store(tmp_path)
    write(tmp_path / "diagnostics/gpu-verification.json", {"passed": True})
    result = Tasks(store, tmp_path).run(
        "verification", [sys.executable, "-c", "pass"], tmp_path / "check.log", fingerprint="current"
    )
    assert result.returncode == 1
    assert read(tmp_path / "diagnostics/verification.json")["passed"] is False


def test_dead_supervisor_cannot_make_its_live_child_look_like_idle_work(tmp_path):
    store = Store(tmp_path)
    tasks = Tasks(store, tmp_path)
    ready = tmp_path / "ready"
    process, task_id = tasks.start("setup", sleeper(ready), tmp_path / "setup.log")
    try:
        wait_for(ready.exists)
        task = read(task_path(store))
        psutil.Process(task["supervisor"]["pid"]).kill()
        process.wait(timeout=10)
        assert alive(task["child"])
        assert Store(tmp_path).compute_busy()
        assert store.background_task()["state"] == "recovery"
        tasks.stop(task_id)
        assert not alive(task["child"])
        assert not store.compute_busy()
    finally:
        tasks.stop(task_id)
        process.wait(timeout=10)


def step_system_clock(monkeypatch, seconds=3600):
    """Make psutil see the wall clock adjusted, as an NTP correction would."""
    boot = psutil.boot_time()
    monkeypatch.setattr("psutil._pslinux.boot_time", lambda: boot + seconds)


@pytest.mark.skipif(sys.platform != "linux", reason="Linux derives process times from the wall clock")
def test_clock_change_cannot_release_a_task_whose_child_is_still_working(tmp_path, monkeypatch):
    store = Store(tmp_path)
    tasks = Tasks(store, tmp_path)
    ready = tmp_path / "ready"
    process, task_id = tasks.start("setup", sleeper(ready), tmp_path / "setup.log")
    child = None
    try:
        wait_for(ready.exists)
        task = read(task_path(store))
        child = psutil.Process(task["child"]["pid"])
        step_system_clock(monkeypatch)
        assert store.background_task()["state"] == "running"  # The supervisor is still there.
        psutil.Process(task["supervisor"]["pid"]).kill()
        process.wait(timeout=10)
        assert store.compute_busy() and child.is_running()
        tasks.stop(task_id)
        wait_for(lambda: not child.is_running() or child.status() == psutil.STATUS_ZOMBIE)
        assert not store.compute_busy()
    finally:
        monkeypatch.undo()
        if child:
            try:
                child.kill()
            except psutil.NoSuchProcess:
                pass
        process.kill()
        process.wait(timeout=10)


LINUX = sys.platform == "linux"


@pytest.fixture
def stranger():
    """A process this test owns, standing in for whatever now holds a recorded PID."""
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    yield child
    child.kill()
    child.wait()


def legacy_identity(pid):
    """The format written by earlier versions: the raw psutil start time."""
    return {"pid": pid, "created": psutil.Process(pid).create_time()}


def abandoned_task(store, child):
    """A record whose app and supervisor are gone, leaving only the child to judge."""
    ended = {}  # No process to find.
    task = {"id": identity(), "kind": "setup", "state": "running", "spawn_started": True}
    write(task_path(store), {**task, "owner": ended, "supervisor": ended, "child": child})
    return task["id"]


def test_process_state_of_live_exited_and_reused_pids(stranger):
    recorded = process_identity(stranger.pid)
    assert process_state(recorded) == "alive"
    assert process_state({**recorded, "created": recorded["created"] - 30}) == "dead"
    assert process_state(None) == process_state({"pid": stranger.pid}) == "dead"
    stranger.kill()
    stranger.wait()
    assert process_state(recorded) == "dead"


def test_uninspectable_process_has_an_unknown_state(monkeypatch, stranger):
    recorded = process_identity(stranger.pid)

    def denied(pid):
        raise psutil.AccessDenied(pid)

    monkeypatch.setattr("photosplat.background.process_identity", denied)
    assert process_state(recorded) == "unknown"
    assert alive(recorded)


@pytest.mark.parametrize("record", [process_identity, legacy_identity])
def test_recovery_terminates_a_child_it_can_prove_it_owns(tmp_path, stranger, record):
    store = Store(tmp_path)
    task_id = abandoned_task(store, record(stranger.pid))
    assert store.compute_busy()
    Tasks(store, tmp_path).stop(task_id)
    assert stranger.wait(timeout=5) is not None
    assert not store.compute_busy()


def test_recovery_leaves_a_reused_pid_running(tmp_path, stranger):
    store = Store(tmp_path)
    recorded = process_identity(stranger.pid)
    task_id = abandoned_task(store, {**recorded, "created": recorded["created"] - 30})
    Tasks(store, tmp_path).stop(task_id)
    assert stranger.poll() is None
    assert not store.compute_busy()


def test_recovery_refuses_to_act_on_a_child_it_cannot_inspect(tmp_path, monkeypatch, stranger):
    store = Store(tmp_path)
    task_id = abandoned_task(store, process_identity(stranger.pid))

    def denied(pid):
        raise psutil.AccessDenied(pid)

    monkeypatch.setattr("photosplat.background.process_identity", denied)
    with pytest.raises(RunConflictError, match="Cannot prove ownership"):
        Tasks(store, tmp_path).stop(task_id)
    assert stranger.poll() is None
    assert store.compute_busy()


@pytest.mark.skipif(not LINUX, reason="Only Linux records from earlier versions are ambiguous")
def test_old_record_that_disagrees_keeps_the_workspace_reserved(tmp_path, monkeypatch, stranger):
    store = Store(tmp_path)
    recorded = legacy_identity(stranger.pid)
    task_id = abandoned_task(store, recorded)
    step_system_clock(monkeypatch)
    assert process_state(recorded) == "unknown"
    with pytest.raises(RunConflictError, match="Cannot prove ownership"):
        Tasks(store, tmp_path).stop(task_id)
    assert stranger.poll() is None
    assert store.compute_busy()
    stranger.kill()
    stranger.wait()
    Tasks(store, tmp_path).stop(task_id)  # Once it has exited there is nothing to protect.
    assert not store.compute_busy()


@pytest.mark.skipif(not LINUX, reason="Only Linux identities include the boot")
def test_identity_from_an_earlier_boot_is_dead(stranger):
    assert process_state({**process_identity(stranger.pid), "boot": "an earlier boot"}) == "dead"


def test_tool_that_exits_before_identification_still_completes(tmp_path, monkeypatch):
    store = Store(tmp_path)
    task = {"id": identity(), "kind": "setup", "state": "starting", "timeout": None}
    command = [sys.executable, "-c", "pass"]
    write(task_path(store), {**task, "command": command, "log": str(tmp_path / "setup.log")})

    def gone_unless_self(pid):
        if pid != os.getpid():
            # Windows raises this for a process that has already exited.
            raise psutil.NoSuchProcess(pid)
        return process_identity(pid)

    monkeypatch.setattr("photosplat.background.process_identity", gone_unless_self)
    assert supervise(tmp_path, task["id"]) == 0
    assert read(task_path(store))["state"] == "complete"
