"""Sketch recognition with a small CNN (ONNX, run by OpenCV; no PyTorch needed at runtime)."""
import json
from functools import lru_cache

import cv2
import numpy as np

from app.core.config import get_settings


def rasterize(strokes: list[list[list[float]]], size: int = 28) -> np.ndarray:
    """Render strokes like the Quick Draw bitmaps: centred, white on black."""
    everything = np.concatenate([np.asarray(s, dtype=float) for s in strokes if s])
    lo, hi = everything.min(axis=0), everything.max(axis=0)
    scale = 232 / max(float((hi - lo).max()), 1.0)
    offset = (256 - (hi - lo) * scale) / 2
    canvas = np.zeros((256, 256), np.uint8)
    for stroke in strokes:
        if not stroke:
            continue
        pts = ((np.asarray(stroke, dtype=float) - lo) * scale + offset).astype(np.int32)
        cv2.polylines(canvas, [pts.reshape(-1, 1, 2)], False, 255, 9, cv2.LINE_AA)
    return cv2.resize(canvas, (size, size), interpolation=cv2.INTER_AREA)


@lru_cache
def _load() -> tuple[cv2.dnn.Net, list[str]] | None:
    s = get_settings()
    if not (s.sketch_model_path.exists() and s.sketch_labels_path.exists()):
        return None
    return cv2.dnn.readNetFromONNX(str(s.sketch_model_path)), json.loads(s.sketch_labels_path.read_text())


def available() -> list[str]:
    loaded = _load()
    return loaded[1] if loaded else []


def classify(strokes: list[list[list[float]]], top: int = 3) -> list[dict]:
    loaded = _load()
    if loaded is None:
        raise RuntimeError("Sketch model is not installed. Run scripts/train_sketch.py.")
    net, labels = loaded
    blob = rasterize(strokes).astype(np.float32).reshape(1, 1, 28, 28) / 255.0
    net.setInput(blob)
    logits = net.forward().reshape(-1)
    probabilities = np.exp(logits - logits.max())
    probabilities /= probabilities.sum()
    order = np.argsort(probabilities)[::-1][:top]
    return [{"label": labels[i], "confidence": round(float(probabilities[i]), 3)} for i in order]
