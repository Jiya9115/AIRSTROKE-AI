"""Turns raw hand landmarks into debounced gestures, actions and events.

Pure Python + NumPy so it can be unit tested without a camera or MediaPipe.
"""
import math
from dataclasses import dataclass, field

import numpy as np

from app.gestures.definitions import DISCRETE_ACTIONS, FINGER_GESTURES, GestureConfig
from app.tracking import landmarks as lm
from app.tracking.filters import OneEuroFilter

LOST_GRACE_S = 0.25


@dataclass
class RawHand:
    handedness: str
    score: float
    points: np.ndarray  # (21, 3), x and y normalised 0..1 in the (mirrored) frame


@dataclass
class HandState:
    filter: OneEuroFilter = field(default_factory=OneEuroFilter)
    stable: str = "none"
    candidate: str = "none"
    candidate_since: float = 0.0
    fired: bool = False
    last_seen: float = 0.0
    pinching: bool = False
    cursor: np.ndarray | None = None
    velocity: tuple[float, float] = (0.0, 0.0)


class GestureEngine:
    def __init__(self, config: GestureConfig | None = None) -> None:
        self.hands: dict[str, HandState] = {}
        self.configure(config or GestureConfig())
        self._two: tuple[float, float] | None = None  # previous (distance, angle)
        self._cooldown_until = 0.0

    def configure(self, config: GestureConfig) -> None:
        self.config = config
        for state in self.hands.values():
            self._tune(state.filter)

    def _tune(self, f: OneEuroFilter) -> None:
        f.min_cutoff = 5.0 - 4.4 * self.config.smoothing
        f.beta = 8.0 - 6.0 * self.config.smoothing

    def _classify(self, state: HandState, p: np.ndarray) -> tuple[str, list[bool], float]:
        fingers, certainty = lm.finger_states(p)
        ratio = lm.pinch_ratio(p)
        # Hysteresis: a pinch is easier to keep than to start.
        limit = self.config.pinch_threshold * (1.35 if state.pinching else 1.0)
        state.pinching = ratio < limit and lm.index_reach(p) > 1.1
        if state.pinching:
            return "pinch", fingers, min(1.0, 0.65 + (limit - ratio))
        for custom in self.config.custom:
            if custom.fingers == fingers:
                return f"custom:{custom.name}", fingers, certainty
        for name, pattern in FINGER_GESTURES.items():
            if all(want is None or want == got for want, got in zip(pattern, fingers)):
                return name, fingers, certainty
        return "none", fingers, certainty

    def action_for(self, gesture: str) -> str:
        if gesture == "pinch":
            return "select"
        return self.config.mapping.get(gesture, "none")

    def update(self, raw: list[RawHand], t: float, aspect: float = 16 / 9) -> dict:
        """Process one frame. ``aspect`` is frame width / height."""
        hands_out: list[dict] = []
        events: list[str] = []
        seen: set[str] = set()

        for index, hand in enumerate(raw[:2]):
            key = hand.handedness if hand.handedness not in seen else f"{hand.handedness}{index}"
            seen.add(key)
            state = self.hands.get(key)
            if state is None:
                state = self.hands[key] = HandState(candidate_since=t)
                self._tune(state.filter)

            previous, previous_t = state.cursor, state.last_seen
            points = state.filter(hand.points, t)
            state.last_seen = t
            # Put x on the same scale as y before measuring anything.
            square = points * np.array([aspect, 1.0, aspect])
            gesture, fingers, certainty = self._classify(state, square)
            confidence = max(0.0, min(1.0, hand.score * (0.4 + 0.6 * certainty)))
            if confidence < self.config.min_confidence:
                gesture = "none"

            state.cursor = points[lm.INDEX_TIP][:2].copy()
            if previous is not None and t > previous_t:
                v = (state.cursor - previous) / (t - previous_t)
                state.velocity = (float(v[0]), float(v[1]))

            if gesture != state.candidate:
                state.candidate, state.candidate_since = gesture, t
            held = t - state.candidate_since
            if state.candidate != state.stable and held >= self.config.debounce_ms / 1000:
                state.stable, state.fired = state.candidate, False

            action = self.action_for(state.stable)
            # Pen lifts the instant the pose changes, so transitions never leave tails.
            active = gesture == state.stable
            progress = 0.0
            if active and action in DISCRETE_ACTIONS and not state.fired:
                progress = min(1.0, held / (self.config.hold_ms / 1000))
                if progress >= 1.0 and t >= self._cooldown_until:
                    events.append(action)
                    state.fired = True
                    self._cooldown_until = t + self.config.cooldown_ms / 1000

            # Swipe: a fast, mostly horizontal open hand.
            vx, vy = state.velocity
            if (
                gesture == "open_palm"
                and abs(vx) > self.config.swipe_speed
                and abs(vx) > 1.8 * abs(vy)
                and t >= self._cooldown_until
            ):
                events.append("swipe_right" if vx > 0 else "swipe_left")
                self._cooldown_until = t + self.config.cooldown_ms / 1000
                state.fired = True  # a swipe must not also open the menu

            pinch_point = (points[lm.THUMB_TIP][:2] + points[lm.INDEX_TIP][:2]) / 2
            hands_out.append({
                "id": key,
                "handedness": hand.handedness,
                "gesture": state.stable,
                "action": action if active else "none",
                "confidence": round(confidence, 3),
                "fingers": fingers,
                "orientation": round(lm.orientation_degrees(square), 1),
                "velocity": [round(vx, 3), round(vy, 3)],
                "hold_progress": round(progress, 2),
                "cursor": _round(pinch_point if state.stable == "pinch" else state.cursor),
                "pinching": state.stable == "pinch" and active,
                "landmarks": [_round(q[:2]) for q in points],
            })

        for key in [k for k, s in self.hands.items() if t - s.last_seen > LOST_GRACE_S]:
            del self.hands[key]

        return {"hands": hands_out, "events": events, "two_hand": self._two_hand(hands_out, aspect)}

    def _two_hand(self, hands: list[dict], aspect: float) -> dict | None:
        """Both hands pinching: distance change zooms, angle change rotates."""
        if len(hands) != 2 or not all(h["pinching"] for h in hands):
            self._two = None
            return None
        a, b = sorted((h["cursor"] for h in hands), key=lambda c: c[0])
        dx, dy = (b[0] - a[0]) * aspect, b[1] - a[1]
        distance, angle = math.hypot(dx, dy), math.atan2(dy, dx)
        out = {"scale": 1.0, "rotate": 0.0, "center": [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}
        if self._two:
            previous_distance, previous_angle = self._two
            scale = distance / max(previous_distance, 1e-6)
            turn = (angle - previous_angle + math.pi) % (2 * math.pi) - math.pi
            # Dead zones stop tremor from drifting the view.
            out["scale"] = round(scale, 4) if abs(scale - 1) > 0.006 else 1.0
            out["rotate"] = round(turn, 4) if abs(turn) > 0.008 else 0.0
        self._two = (distance, angle)
        return out


def _round(point: np.ndarray) -> list[float]:
    return [round(float(point[0]), 4), round(float(point[1]), 4)]
