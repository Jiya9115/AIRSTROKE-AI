"""Built-in gestures, actions and the configurable defaults."""
from pydantic import BaseModel, Field

# name -> [thumb, index, middle, ring, pinky]; None means "either".
FINGER_GESTURES: dict[str, list[bool | None]] = {
    "point": [None, True, False, False, False],
    "peace": [None, True, True, False, False],
    "three": [None, True, True, True, False],
    "four": [False, True, True, True, True],
    "open_palm": [True, True, True, True, True],
    "fist": [None, False, False, False, False],
}

ACTIONS = [
    "draw", "navigate", "undo", "redo", "menu", "pause", "erase",
    "clear", "next_slide", "prev_slide", "none",
]

DEFAULT_MAPPING: dict[str, str] = {
    "point": "draw",
    "peace": "navigate",
    "three": "undo",
    "four": "redo",
    "open_palm": "menu",
    "fist": "pause",
}

# Actions that fire once after the gesture has been held, not continuously.
DISCRETE_ACTIONS = {"undo", "redo", "menu", "clear", "next_slide", "prev_slide"}


class CustomGesture(BaseModel):
    name: str = Field(min_length=1, max_length=30)
    fingers: list[bool] = Field(min_length=5, max_length=5)


class GestureConfig(BaseModel):
    mapping: dict[str, str] = Field(default_factory=lambda: dict(DEFAULT_MAPPING))
    custom: list[CustomGesture] = Field(default_factory=list, max_length=12)
    min_detection: float = Field(0.6, ge=0.3, le=0.95)
    min_tracking: float = Field(0.5, ge=0.3, le=0.95)
    min_confidence: float = Field(0.55, ge=0.0, le=0.95)
    debounce_ms: int = Field(90, ge=0, le=600)
    hold_ms: int = Field(500, ge=100, le=2000)
    cooldown_ms: int = Field(800, ge=100, le=3000)
    pinch_threshold: float = Field(0.32, ge=0.15, le=0.7)
    smoothing: float = Field(0.5, ge=0.0, le=1.0)  # 0 = raw and fast, 1 = very smooth
    swipe_speed: float = Field(1.1, ge=0.4, le=4.0)  # frame widths per second
