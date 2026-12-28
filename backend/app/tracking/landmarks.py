"""Geometry on the 21 MediaPipe hand landmarks. Independent of hand orientation."""
import math

import numpy as np

WRIST, THUMB_MCP, THUMB_IP, THUMB_TIP = 0, 2, 3, 4
INDEX_MCP, INDEX_TIP, MIDDLE_MCP, PINKY_MCP = 5, 8, 9, 17
# (MCP, PIP, TIP) for index, middle, ring, pinky.
FINGERS = ((5, 6, 8), (9, 10, 12), (13, 14, 16), (17, 18, 20))


def dist(p: np.ndarray, a: int, b: int) -> float:
    return float(np.linalg.norm(p[a] - p[b]))


def palm_size(p: np.ndarray) -> float:
    return max(dist(p, WRIST, MIDDLE_MCP), 1e-6)


def _straightness(p: np.ndarray, a: int, b: int, c: int) -> float:
    """Cosine between segments a->b and b->c: 1 is straight, -1 is folded back."""
    u, v = p[b] - p[a], p[c] - p[b]
    return float(np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9))


def finger_states(p: np.ndarray) -> tuple[list[bool], float]:
    """Return [thumb, index, middle, ring, pinky] extended flags and a 0..1 certainty.

    ``p`` is (21, 3) in pixel-proportional units (x and y on the same scale).
    """
    states: list[bool] = []
    margins: list[float] = []

    # Thumb: straight, and held away from the base of the little finger.
    spread = dist(p, THUMB_TIP, PINKY_MCP) / max(dist(p, INDEX_MCP, PINKY_MCP), 1e-6)
    straight = _straightness(p, THUMB_MCP, THUMB_IP, THUMB_TIP)
    states.append(spread > 1.55 and straight > 0.5)
    margins.append(min(1.0, abs(spread - 1.55) / 0.4))

    for mcp, pip, tip in FINGERS:
        s = _straightness(p, mcp, pip, tip)
        reach = dist(p, tip, WRIST) / max(dist(p, pip, WRIST), 1e-6)
        states.append(s > 0.35 and reach > 1.08)
        margins.append(min(1.0, max(abs(s - 0.35) / 0.5, abs(reach - 1.08) / 0.2)))

    return states, float(np.mean(margins))


def pinch_ratio(p: np.ndarray) -> float:
    """Thumb tip to index tip distance, relative to palm size."""
    return dist(p, THUMB_TIP, INDEX_TIP) / palm_size(p)


def index_reach(p: np.ndarray) -> float:
    """How far the index tip is from the wrist. Small values mean a closed fist."""
    return dist(p, INDEX_TIP, WRIST) / palm_size(p)


def orientation_degrees(p: np.ndarray) -> float:
    """0 = fingers pointing up, positive = tilted clockwise on screen."""
    v = p[MIDDLE_MCP] - p[WRIST]
    return math.degrees(math.atan2(float(v[0]), float(-v[1])))
