"""Fetch Google's hand landmark model if it is missing."""
import urllib.request
from pathlib import Path

URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
TARGET = Path(__file__).resolve().parents[1] / "models" / "hand_landmarker.task"

if TARGET.exists():
    print(f"Model already present: {TARGET}")
else:
    TARGET.parent.mkdir(exist_ok=True)
    urllib.request.urlretrieve(URL, TARGET)
    print(f"Downloaded to {TARGET}")
