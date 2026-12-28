"""Thin wrapper around the MediaPipe Hand Landmarker (Tasks API)."""
from pathlib import Path

import cv2
import numpy as np

from app.gestures.engine import RawHand


class DetectorUnavailable(RuntimeError):
    pass


class HandDetector:
    def __init__(self, model_path: Path, min_detection: float = 0.6, min_tracking: float = 0.5) -> None:
        try:
            import mediapipe as mp
            from mediapipe.tasks.python import BaseOptions, vision
        except ImportError as exc:
            raise DetectorUnavailable("MediaPipe is not installed. Run: pip install -r requirements.txt") from exc
        if not model_path.exists():
            raise DetectorUnavailable(f"Hand model missing at {model_path}. Run: python scripts/download_model.py")
        self._mp = mp
        base_kwargs: dict = {"model_asset_path": str(model_path)}
        if hasattr(BaseOptions, "Delegate"):
            base_kwargs["delegate"] = BaseOptions.Delegate.CPU
        options = vision.HandLandmarkerOptions(
            base_options=BaseOptions(**base_kwargs),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=min_detection,
            min_hand_presence_confidence=min_tracking,
            min_tracking_confidence=min_tracking,
        )
        self._landmarker = vision.HandLandmarker.create_from_options(options)
        self._last_ms = -1

    def detect_jpeg(self, data: bytes, timestamp_ms: int) -> tuple[list[RawHand], float]:
        """Return hands and the frame aspect ratio. Raises ValueError on a bad image."""
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Frame is not a valid image")
        height, width = image.shape[:2]
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        self._last_ms = max(timestamp_ms, self._last_ms + 1)  # must strictly increase
        result = self._landmarker.detect_for_video(
            self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb), self._last_ms
        )
        hands = [
            RawHand(
                handedness=info[0].category_name,
                score=float(info[0].score),
                points=np.array([[q.x, q.y, q.z] for q in points]),
            )
            for points, info in zip(result.hand_landmarks, result.handedness)
        ]
        return hands, width / height

    def close(self) -> None:
        self._landmarker.close()
