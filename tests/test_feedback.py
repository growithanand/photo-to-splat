import io
import struct

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import photosplat.app
from photosplat.app import create_app
from photosplat.images import import_image
from photosplat.pipeline import tail
from photosplat.store import Store


def picture(fmt="JPEG"):
    buffer = io.BytesIO()
    Image.new("RGB", (80, 60), (20, 90, 140)).save(buffer, format=fmt)
    return buffer.getvalue()


def bad_checksum_png():
    data = bytearray(picture("PNG"))
    start = data.index(b"IDAT")
    length = struct.unpack(">I", data[start - 4 : start])[0]
    data[start + 4 + length] ^= 0xFF
    return bytes(data)


@pytest.mark.parametrize(
    ("name", "payload"),
    [
        ("notes.jpg", b"not an image"),
        ("cut.jpg", picture()[:200]),
        ("cut.tif", picture("TIFF")[:100]),
        ("broken.png", bad_checksum_png()),
    ],
    ids=["garbage", "truncated-jpeg", "truncated-tiff", "bad-png-checksum"],
)
def test_damaged_images_give_plain_messages_and_keep_diagnostics(tmp_path, caplog, name, payload):
    store = Store(tmp_path)
    scene = store.create_scene("Damaged")
    with pytest.raises(ValueError) as failure:
        import_image(store, scene["id"], name, payload)
    message = str(failure.value)
    assert message.startswith(f"{name}: this image cannot be safely decoded.")
    assert "0x" not in message and "object at" not in message and str(tmp_path) not in message
    assert "Could not decode" in caplog.text


def test_oversized_images_name_the_file(tmp_path, monkeypatch):
    store = Store(tmp_path)
    scene = store.create_scene("Huge")
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 3000)
    with pytest.raises(ValueError, match=r"^huge\.jpg: use photos smaller than 80 megapixels\.$"):
        import_image(store, scene["id"], "folder/huge.jpg", picture())


def test_partial_import_and_save_failure(tmp_path, monkeypatch):
    app = create_app(tmp_path, worker=False)
    real = photosplat.app.import_image

    def save(store, scene_id, name, payload):
        if name == "locked.jpg":
            raise PermissionError(13, "Permission denied", str(tmp_path / "secret"))
        return real(store, scene_id, name, payload)

    monkeypatch.setattr(photosplat.app, "import_image", save)
    with TestClient(app) as client:
        scene = client.post("/api/scenes", json={"name": "Mixed"}).json()
        files = [
            ("files", (name, payload, "image/jpeg"))
            for name, payload in [("ok.jpg", picture()), ("bad.jpg", b"x"), ("locked.jpg", b"x")]
        ]
        result = client.post(f"/api/scenes/{scene['id']}/photos", files=files).json()
    assert [item["name"] for item in result["imported"]] == ["ok.jpg"]
    assert result["errors"][0].startswith("bad.jpg: this image cannot")
    assert result["errors"][1] == (
        "locked.jpg: could not be saved to the workspace. Check free space and folder permissions."
    )


def test_log_display_removes_control_sequences_and_keeps_text(tmp_path):
    path = tmp_path / "train.log"
    stored = (
        b"\x1b[32mReady\x1b[0m [12A] stays [INFO] array[3]\r\n"
        b"\x1b[12A\x1b[1K\rStep 10\n\x1b]0;title\x07\x1b(BError: failed\n"
    )
    path.write_bytes(stored)
    assert tail(path) == "Ready [12A] stays [INFO] array[3]\r\n\rStep 10\nError: failed\n"
    assert path.read_bytes() == stored


@pytest.mark.parametrize("kept", range(1, 8))
def test_log_display_handles_a_sequence_cut_by_the_size_limit(tmp_path, kept):
    path = tmp_path / "train.log"
    rest = b"Step (% Done)\n"
    path.write_bytes(b"x" * 100 + b"\x1b[12A\x1b[1K" + rest)
    # The window starts somewhere inside the two cursor sequences.
    limit = len(rest) + kept
    assert tail(path, limit) == rest.decode()
