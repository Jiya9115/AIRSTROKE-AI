import numpy as np
import pytest

from app.ai import assets, shapes, sketch

rng = np.random.default_rng(3)


def rough(corners, n=30, noise=2.5):
    out = []
    for a, b in zip(corners[:-1], corners[1:]):
        out += [list(np.array(a) + (np.array(b) - np.array(a)) * t + rng.normal(0, noise, 2))
                for t in np.linspace(0, 1, n, endpoint=False)]
    return out + [list(corners[-1])]


def ring(cx, cy, rx, ry):
    return [[cx + rx * np.cos(a) + rng.normal(0, 2), cy + ry * np.sin(a) + rng.normal(0, 2)]
            for a in np.linspace(0, 2 * np.pi, 80)]


@pytest.mark.parametrize("points,kind", [
    (rough([(20, 20), (320, 30)]), "line"),
    (rough([(50, 50), (250, 50), (250, 200), (50, 200), (50, 50)]), "rect"),
    (rough([(150, 30), (280, 240), (30, 240), (150, 30)]), "triangle"),
    (ring(200, 200, 110, 105), "ellipse"),
    (ring(200, 200, 160, 70), "ellipse"),
    (rough([(20, 100), (300, 100), (255, 70), (300, 100), (255, 130)]), "arrow"),
])
def test_rough_strokes_are_recognised(points, kind):
    assert shapes.recognize(points)["kind"] == kind


def test_scribbles_and_dots_are_left_alone():
    assert shapes.recognize(rng.uniform(0, 300, (40, 2)).tolist()) is None
    assert shapes.recognize([[1, 1], [2, 2]]) is None


def test_near_circle_is_corrected_to_a_circle():
    shape = shapes.recognize(ring(200, 200, 110, 102))
    assert shape["w"] == shape["h"]


def test_sketch_model_recognises_simple_drawings():
    if not sketch.available():
        pytest.skip("sketch model not installed")
    circle = [[[100 + 80 * np.cos(a), 100 + 80 * np.sin(a)] for a in np.linspace(0, 6.29, 60)]]
    ladder = [[[40, 0], [40, 200]], [[120, 0], [120, 200]]] + [[[40, y], [120, y]] for y in (30, 70, 110, 150)]
    assert len(sketch.classify(circle)) == 3
    assert sketch.classify(ladder)[0]["label"] == "ladder"


def test_import_refuses_other_hosts():
    for url in ("http://api.iconify.design/x.svg", "https://127.0.0.1/a.png", "file:///etc/passwd"):
        with pytest.raises(assets.AssetError):
            assets.fetch_as_data_url(url)
