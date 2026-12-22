"""Keep the reasoning behind a temporary dependency-audit exception true.

CI ignores GHSA-rr9w-vmjp-9cg9 (Pillow's ImageMath integer divide and modulo) because the
application never calls ImageMath. If that stops being true, the exception must go.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_application_does_not_use_pillow_image_math():
    offenders = [
        str(path.relative_to(ROOT))
        for folder in ("src", "scripts")
        for path in (ROOT / folder).rglob("*.py")
        if "ImageMath" in path.read_text(encoding="utf-8")
    ]
    assert not offenders, (
        f"Remove the GHSA-rr9w-vmjp-9cg9 audit exception before using ImageMath: {offenders}"
    )
