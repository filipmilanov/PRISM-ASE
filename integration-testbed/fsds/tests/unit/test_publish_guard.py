from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_publish_guard_requires_distributable_true_label():
    text = (ROOT / "scripts/guard_publishable_images.sh").read_text()
    assert 'com.fsds.distributable' in text
    assert '!= "true"' in text
    assert "refusing to publish non-distributable image" in text

