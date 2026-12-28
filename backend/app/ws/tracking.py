"""WebSocket protocol.

Client -> server: binary JPEG frames, or JSON {"type": "config", "config": {...}}.
Server -> client: one "result" (or "error") per frame, so the client can pace itself.
"""
import asyncio
import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from app.core.config import get_settings
from app.gestures.definitions import GestureConfig
from app.gestures.engine import GestureEngine
from app.tracking.detector import DetectorUnavailable, HandDetector

logger = logging.getLogger(__name__)
router = APIRouter()
MAX_FRAME_BYTES = 600_000


@router.websocket("/ws/tracking")
async def tracking(ws: WebSocket) -> None:
    settings = get_settings()
    origin = ws.headers.get("origin")
    if origin and origin not in settings.origins:
        await ws.close(code=1008)
        return
    await ws.accept()
    engine = GestureEngine()
    detector: HandDetector | None = None
    loop = asyncio.get_running_loop()
    # One thread per connection: MediaPipe objects are not thread safe.
    pool = ThreadPoolExecutor(max_workers=1)

    async def build() -> HandDetector:
        cfg = engine.config
        return await loop.run_in_executor(
            pool, HandDetector, settings.hand_model_path, cfg.min_detection, cfg.min_tracking
        )

    try:
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break
            if message.get("text") is not None:
                try:
                    body = json.loads(message["text"])
                    if body.get("type") != "config":
                        continue
                    config = GestureConfig.model_validate(body.get("config", {}))
                except (json.JSONDecodeError, ValidationError, AttributeError):
                    await ws.send_json({"type": "error", "message": "Invalid configuration", "fatal": False})
                    continue
                old = engine.config
                engine.configure(config)
                if detector and (old.min_detection, old.min_tracking) != (config.min_detection, config.min_tracking):
                    detector.close()
                    detector = None
                continue

            data = message.get("bytes") or b""
            if len(data) > MAX_FRAME_BYTES:
                await ws.send_json({"type": "error", "message": "Frame too large", "fatal": False})
                continue
            started = time.perf_counter()
            try:
                if detector is None:
                    detector = await build()
                hands, aspect = await loop.run_in_executor(
                    pool, detector.detect_jpeg, data, int(time.monotonic() * 1000)
                )
            except DetectorUnavailable as exc:
                await ws.send_json({"type": "error", "message": str(exc), "fatal": True})
                break
            except ValueError as exc:
                await ws.send_json({"type": "error", "message": str(exc), "fatal": False})
                continue
            except Exception as exc:
                logger.exception("Tracking frame processing failed")
                await ws.send_json(
                    {"type": "error", "message": f"Hand tracking error: {type(exc).__name__}: {exc}", "fatal": True}
                )
                break
            result = engine.update(hands, time.monotonic(), aspect)
            result["type"] = "result"
            result["processing_ms"] = round((time.perf_counter() - started) * 1000, 1)
            await ws.send_json(result)
    except WebSocketDisconnect:
        pass
    finally:
        if detector:
            pool.submit(detector.close)
        pool.shutdown(wait=False)
