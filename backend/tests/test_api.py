import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core.config import get_settings
from app.main import app


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def test_project_lifecycle(client):
    document = {"width": 800, "height": 600, "background": "#fff", "layers": [{"id": "a", "objects": [{}, {}]}]}
    created = client.post("/api/projects", json={"name": "Test", "document": document}).json()
    assert created["object_count"] == 2
    pid = created["id"]
    assert client.get(f"/api/projects/{pid}").json()["document"] == document
    assert client.put(f"/api/projects/{pid}", json={"name": "New", "document": document}).json()["name"] == "New"
    assert client.delete(f"/api/projects/{pid}").status_code == 204
    assert client.get(f"/api/projects/{pid}").status_code == 404


def test_invalid_document_is_rejected(client):
    assert client.post("/api/projects", json={"name": "x", "document": {"layers": "no"}}).status_code == 422


def test_preferences_and_sessions(client):
    client.put("/api/preferences/app", json={"value": {"a": 1}})
    assert client.get("/api/preferences/app").json() == {"value": {"a": 1}}
    client.post("/api/sessions", json={"mode": "studio", "duration_s": 3, "frames": 40})
    assert client.get("/api/sessions").json()[0]["frames"] == 40


def test_external_control_is_off_by_default(client):
    assert client.post("/api/presentation/external", json={"command": "next"}).status_code == 503


def test_foreign_host_and_origin_are_refused(client):
    assert client.get("/api/health", headers={"host": "evil.example"}).status_code == 400
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/tracking", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_websocket_processes_frames_and_survives_bad_input(client):
    if not get_settings().hand_model_path.exists():
        pytest.skip("hand model not installed")
    blank = cv2.imencode(".jpg", np.zeros((360, 640, 3), np.uint8))[1].tobytes()
    with client.websocket_connect("/ws/tracking") as ws:
        ws.send_text("not json")
        assert ws.receive_json()["type"] == "error"
        ws.send_bytes(b"not an image")
        assert ws.receive_json()["fatal"] is False
        ws.send_json({"type": "config", "config": {"smoothing": 0.2}})
        ws.send_bytes(blank)
        result = ws.receive_json()
        assert result["type"] == "result" and result["hands"] == []
        assert result["processing_ms"] >= 0
