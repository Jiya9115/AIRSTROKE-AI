"""Optional control of other programs (PowerPoint, Keynote, PDF viewers) by key presses.

Add another adapter here to drive a specific application's API instead.
"""
from app.core.config import get_settings

KEYS = {"next": "right", "previous": "left", "start": "f5", "stop": "esc"}


def status() -> dict:
    if not get_settings().enable_external_control:
        return {"enabled": False, "reason": "Set ENABLE_EXTERNAL_CONTROL=true in backend/.env"}
    try:
        import pyautogui  # noqa: F401
    except Exception as exc:  # pyautogui raises non-ImportError errors without a display
        return {"enabled": False, "reason": f"pyautogui unavailable: {exc}. Run: pip install pyautogui"}
    return {"enabled": True, "reason": ""}


def send(command: str) -> None:
    state = status()
    if not state["enabled"]:
        raise RuntimeError(state["reason"])
    import pyautogui

    pyautogui.press(KEYS[command])
