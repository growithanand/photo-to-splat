import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from photosplat.app import create_app
from photosplat.images import import_image
from photosplat.models import RunOptions
from photosplat.store import Store, read


def capture(root):
    store = Store(root)
    scene = store.create_scene("Presets")
    for i in range(12):
        buffer = io.BytesIO()
        Image.new("RGB", (80, 60), (i * 17, 90, 140)).save(buffer, format="JPEG")
        import_image(store, scene["id"], f"photo-{i}.jpg", buffer.getvalue())
    return store, scene


@pytest.mark.parametrize(
    ("sent", "preset", "steps"),
    [
        ({}, "quick", 7000),
        ({"preset": "balanced", "steps": 30000}, "balanced", 30000),
        ({"preset": "quick", "steps": 4321}, "custom", 4321),
        ({"preset": "balanced"}, "quick", 7000),
        ({"steps": 30000}, "balanced", 30000),
        ({"preset": "custom", "steps": 7000}, "quick", 7000),
    ],
)
def test_saved_preset_describes_the_saved_steps(tmp_path, sent, preset, steps):
    store, scene = capture(tmp_path)
    run = store.create_run(scene["id"], sent)
    saved = store.get("runs", run["id"])["settings"]
    assert (saved["preset"], saved["steps"]) == (preset, steps)


def test_custom_runs_are_accepted_and_old_labels_are_left_alone(tmp_path):
    store, scene = capture(tmp_path)
    app = create_app(tmp_path, worker=False)
    with TestClient(app) as client:
        response = client.post(f"/api/scenes/{scene['id']}/runs", json={"preset": "custom", "steps": 500})
        assert response.status_code == 201
        assert response.json()["settings"]["preset"] == "custom"
    # A record written before this change may carry a label that does not match.
    run = store.get("runs", response.json()["id"])
    run["settings"]["preset"] = "quick"
    store.save("runs", run)
    path = store.path("runs", run["id"]) / "record.json"
    before = path.read_bytes()
    assert Store(tmp_path).get("runs", run["id"])["settings"]["preset"] == "quick"
    assert not Store(tmp_path).issues("runs")
    assert path.read_bytes() == before
    assert read(path)["settings"]["steps"] == 500


def test_step_limits_are_unchanged():
    assert RunOptions(steps=100).steps == 100
    assert RunOptions(steps=100000).steps == 100000
    for steps in (99, 100001):
        with pytest.raises(ValueError):
            RunOptions(steps=steps)
