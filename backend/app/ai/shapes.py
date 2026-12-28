"""Geometric recognition of rough strokes: line, arrow, triangle, rectangle, ellipse."""
import math

import cv2
import numpy as np


def _resample(p: np.ndarray, n: int = 96) -> np.ndarray:
    steps = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    at = np.linspace(0, steps[-1], n)
    return np.stack([np.interp(at, steps, p[:, 0]), np.interp(at, steps, p[:, 1])], axis=1)


def _point(q: np.ndarray) -> list[float]:
    return [round(float(q[0]), 1), round(float(q[1]), 1)]


def _snap_angle(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Snap a->b to the nearest 45 degrees when within 6 degrees of it."""
    v = b - a
    angle = math.atan2(v[1], v[0])
    target = round(angle / (math.pi / 4)) * (math.pi / 4)
    if abs(angle - target) > math.radians(6):
        return b
    return a + np.linalg.norm(v) * np.array([math.cos(target), math.sin(target)])


def _segment_distance(p: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ab = b - a
    t = np.clip((p - a) @ ab / max(float(ab @ ab), 1e-9), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


def _polygon_error(p: np.ndarray, corners: np.ndarray) -> float:
    d = [_segment_distance(p, corners[i], corners[(i + 1) % len(corners)]) for i in range(len(corners))]
    return float(np.mean(np.min(d, axis=0)))


def _arrow(p: np.ndarray, diag: float) -> dict | None:
    """One-stroke arrow: shaft, then the head drawn from the tip."""
    poly = cv2.approxPolyDP(p.astype(np.float32).reshape(-1, 1, 2), 0.035 * diag, False).reshape(-1, 2)
    if not 4 <= len(poly) <= 7:
        return None
    start, tip = poly[0], poly[1]
    shaft = np.linalg.norm(tip - start)
    head = poly[2:]
    head_reach = np.linalg.norm(head - tip, axis=1)
    if shaft < 0.55 * diag or head_reach.max() > 0.55 * shaft:
        return None
    # The head must fold back towards the start of the shaft.
    back = (start - tip) / shaft
    if max(float((h - tip) @ back) for h in head) < 0.08 * shaft:
        return None
    return {"kind": "arrow", "start": _point(start), "end": _point(_snap_angle(start, tip))}


def recognize(points: list[list[float]]) -> dict | None:
    """Return a clean shape description, or None when the stroke matches nothing well."""
    raw = np.asarray(points, dtype=float)
    if raw.ndim != 2 or len(raw) < 6:
        return None
    lo, hi = raw.min(axis=0), raw.max(axis=0)
    diag = float(np.linalg.norm(hi - lo))
    if diag < 20:
        return None
    p = _resample(raw)
    length = float(np.sum(np.linalg.norm(np.diff(raw, axis=0), axis=1)))
    gap = float(np.linalg.norm(p[-1] - p[0]))

    chord_error = float(np.max(_segment_distance(p, p[0], p[-1])))
    if gap > 0.9 * diag and chord_error < 0.07 * diag and length < 1.25 * gap:
        return {"kind": "line", "start": _point(p[0]), "end": _point(_snap_angle(p[0], p[-1]))}

    if gap > 0.28 * diag:  # open stroke
        return _arrow(p, diag)

    hull = cv2.convexHull(p.astype(np.float32))
    perimeter = cv2.arcLength(hull, True)
    candidates: list[tuple[float, dict]] = []

    for sides, kind in ((3, "triangle"), (4, "rect")):
        for eps in (0.02, 0.03, 0.045, 0.06, 0.08):
            corners = cv2.approxPolyDP(hull, eps * perimeter, True).reshape(-1, 2)
            if len(corners) != sides:
                continue
            if kind == "triangle":
                candidates.append((_polygon_error(p, corners), {"kind": kind, "points": [_point(c) for c in corners]}))
            else:
                (cx, cy), (w, h), angle = cv2.minAreaRect(hull)
                box = cv2.boxPoints(((cx, cy), (w, h), angle))
                tilt = ((angle + 45) % 90) - 45
                if abs(tilt) < 10:  # nearly level: make it exactly level
                    tilt = 0.0
                    x, y = lo
                    w, h = hi - lo
                    cx, cy = x + w / 2, y + h / 2
                    box = np.array([[x, y], [x + w, y], [x + w, y + h], [x, y + h]])
                elif abs(((angle - tilt) / 90) % 2 - 1) < 0.5:
                    w, h = h, w
                if abs(w - h) < 0.1 * max(w, h):
                    w = h = (w + h) / 2
                candidates.append((
                    _polygon_error(p, box),
                    {"kind": "rect", "cx": round(float(cx), 1), "cy": round(float(cy), 1),
                     "w": round(float(w), 1), "h": round(float(h), 1), "angle": round(math.radians(tilt), 4)},
                ))
            break

    if len(hull) >= 5:
        (cx, cy), (w, h), angle = cv2.fitEllipse(p.astype(np.float32))
        if w > 1 and h > 1:
            t = math.radians(angle)
            q = (p - [cx, cy]) @ np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]])
            radial = np.hypot(q[:, 0] / (w / 2), q[:, 1] / (h / 2))
            error = float(np.mean(np.abs(radial - 1))) * (w + h) / 4
            if abs(w - h) < 0.15 * max(w, h):
                w = h = (w + h) / 2
                angle = 0.0
            candidates.append((error, {
                "kind": "ellipse", "cx": round(float(cx), 1), "cy": round(float(cy), 1),
                "w": round(float(w), 1), "h": round(float(h), 1), "angle": round(math.radians(angle), 4),
            }))

    if not candidates:
        return None
    error, best = min(candidates, key=lambda c: c[0])
    return best if error < 0.045 * diag else None
