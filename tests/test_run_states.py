"""Run records keep when a run ended, and say when Resume would be refused."""

import time

from fastapi.testclient import TestClient
from test_recovery import capture

from photosplat import pipeline
from photosplat.app import create_app
from photosplat.store import Store


def settle(store, run_id, status):
    deadline = time.monotonic() + 10
    while store.get("runs", run_id)["status"] != status and time.monotonic() < deadline:
        time.sleep(0.05)
    return store.get("runs", run_id)


def test_worker_records_when_runs_fail_or_are_interrupted(tmp_path, monkeypatch):
    store = Store(tmp_path)
    scene = capture(store)
    for error, status in [(RuntimeError("boom"), "failed"), (pipeline.InterruptedRun("halt"), "interrupted")]:

        def fail(self, run_id, error=error):
            raise error

        monkeypatch.setattr(pipeline.Pipeline, "run", fail)
        run = store.create_run(scene["id"], {})
        queue = pipeline.Queue(store, lambda: None)
        queue.start()
        try:
            saved = settle(store, run["id"], status)
        finally:
            queue.close()
        assert saved["status"] == status and saved["stopped_at"]


def test_stop_and_resume_maintain_the_stop_time(tmp_path):
    store = Store(tmp_path)
    run = store.create_run(capture(store)["id"], {})
    stopped = store.stop_run(run["id"])
    assert stopped["status"] == "cancelled" and stopped["stopped_at"]
    resumed = store.resume_run(run["id"], {})
    assert resumed["status"] == "queued" and resumed["stopped_at"] is None


def test_run_details_report_a_runtime_mismatch_without_changing_the_record(tmp_path):
    store = Store(tmp_path)
    run = store.create_run(capture(store)["id"], {})
    with TestClient(create_app(tmp_path, worker=False)) as client:
        assert client.get(f"/api/runs/{run['id']}").json()["resume_blocked"] is None
        store.update("runs", run["id"], status="failed", runtime={"mode": "other"})
        record = store.path("runs", run["id"]) / "record.json"
        before = record.read_bytes()
        assert "runtime settings" in client.get(f"/api/runs/{run['id']}").json()["resume_blocked"]
        assert client.post(f"/api/runs/{run['id']}/resume").status_code == 409
        assert record.read_bytes() == before
