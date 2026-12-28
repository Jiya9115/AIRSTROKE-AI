import numpy as np
import pytest

from app.gestures.definitions import CustomGesture, GestureConfig
from app.gestures.engine import GestureEngine, RawHand
from app.tracking import landmarks as lm
from app.tracking.filters import OneEuroFilter


def hand(fingers=(0, 1, 0, 0, 0), dx=0.0, pinch=False, handedness="Right") -> RawHand:
    """A synthetic upright hand. x, y are frame fractions for a square frame."""
    p = np.zeros((21, 3))
    p[0] = (0.5, 0.8, 0)
    thumb = [(0.43, 0.75), (0.39, 0.70)]
    thumb += [(0.35, 0.65), (0.31, 0.60)] if fingers[0] else [(0.42, 0.66), (0.47, 0.67)]
    for i, (x, y) in enumerate(thumb, start=1):
        p[i] = (x, y, 0)
    for f, x in enumerate((0.44, 0.50, 0.55, 0.60)):
        base = 5 + f * 4
        ys = (0.62, 0.52, 0.45, 0.39) if fingers[f + 1] else (0.62, 0.55, 0.60, 0.66)
        for j, y in enumerate(ys):
            p[base + j] = (x, y, 0)
    if pinch:
        p[4] = p[8] + (0.01, 0.0, 0)
    p[:, 0] += dx
    return RawHand(handedness, 0.98, p)


def run(engine, frames, start=0.0, step=1 / 30):
    out, events, t = None, [], start
    for raw in frames:
        out = engine.update(raw, t, aspect=1.0)
        events += out["events"]
        t += step
    return out, events, t


@pytest.mark.parametrize("fingers,name", [
    ((0, 1, 0, 0, 0), "point"), ((0, 1, 1, 0, 0), "peace"), ((0, 1, 1, 1, 0), "three"),
    ((0, 1, 1, 1, 1), "four"), ((1, 1, 1, 1, 1), "open_palm"), ((0, 0, 0, 0, 0), "fist"),
])
def test_each_pose_is_recognised(fingers, name):
    out, _, _ = run(GestureEngine(), [[hand(fingers)]] * 8)
    assert out["hands"][0]["gesture"] == name


def test_finger_states_do_not_depend_on_orientation():
    p = hand((0, 1, 1, 0, 0)).points
    rotated = p @ np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]])
    assert lm.finger_states(rotated)[0] == lm.finger_states(p)[0]


def test_pinch_is_detected_and_takes_priority():
    out, _, _ = run(GestureEngine(), [[hand((1, 1, 1, 1, 1), pinch=True)]] * 8)
    assert out["hands"][0]["gesture"] == "pinch" and out["hands"][0]["pinching"]


def test_a_one_frame_flicker_does_not_change_the_gesture():
    engine = GestureEngine()
    _, _, t = run(engine, [[hand()]] * 8)
    out, _, _ = run(engine, [[hand((0, 1, 1, 0, 0))]], start=t)
    assert out["hands"][0]["gesture"] == "point"
    assert out["hands"][0]["action"] == "none"  # but the pen is lifted immediately


def test_undo_needs_a_hold_and_fires_once():
    engine = GestureEngine(GestureConfig(hold_ms=500))
    _, early, t = run(engine, [[hand((0, 1, 1, 1, 0))]] * 9)
    assert early == []
    _, later, _ = run(engine, [[hand((0, 1, 1, 1, 0))]] * 90, start=t)
    assert later == ["undo"]


def test_swipe_emits_one_event_and_no_menu():
    frames = [[hand((1, 1, 1, 1, 1), dx=-0.25 + i * 0.07)] for i in range(8)]
    _, events, _ = run(GestureEngine(), frames)
    assert events == ["swipe_right"]


def test_mapping_and_custom_gestures_are_configurable():
    engine = GestureEngine(GestureConfig(
        mapping={"point": "erase", "custom:rock": "clear"},
        custom=[CustomGesture(name="rock", fingers=[False, True, False, False, True])],
    ))
    out, _, _ = run(engine, [[hand()]] * 8)
    assert out["hands"][0]["action"] == "erase"
    _, events, _ = run(engine, [[hand((0, 1, 0, 0, 1))]] * 30, start=1.0)
    assert events == ["clear"]


def test_two_pinching_hands_zoom():
    engine = GestureEngine()
    frames = [[hand(pinch=True, dx=-0.2 - i * 0.02, handedness="Left"), hand(pinch=True, dx=0.2 + i * 0.02)]
              for i in range(12)]
    out, _, _ = run(engine, frames)
    assert out["two_hand"]["scale"] > 1.01
    assert abs(out["two_hand"]["rotate"]) < 0.01


def test_lost_hand_is_forgotten_after_the_grace_period():
    engine = GestureEngine()
    _, _, t = run(engine, [[hand()]] * 8)
    run(engine, [[]] * 3, start=t)
    assert engine.hands
    run(engine, [[]] * 20, start=t + 0.2)
    assert not engine.hands


def test_low_confidence_is_ignored():
    raw = hand()
    raw.score = 0.3
    out, _, _ = run(GestureEngine(), [[raw]] * 8)
    assert out["hands"][0]["gesture"] == "none"


def test_one_euro_reduces_jitter_and_starts_at_first_sample():
    rng = np.random.default_rng(0)
    f = OneEuroFilter(min_cutoff=1.0, beta=0.0)
    noisy = 0.5 + rng.normal(0, 0.01, 200)
    smooth = [float(f(np.array([v]), i / 30)[0]) for i, v in enumerate(noisy)]
    assert smooth[0] == noisy[0]
    assert np.std(smooth[30:]) < np.std(noisy[30:]) * 0.6
