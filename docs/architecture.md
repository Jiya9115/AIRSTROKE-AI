# Architecture

## Frame loop

1. `services/tracking.ts` mirrors the video, encodes a small JPEG and sends it over `/ws/tracking`.
2. `ws/tracking.py` runs detection on a dedicated thread per connection.
3. `gestures/engine.py` smooths landmarks, classifies poses, debounces, and emits events.
4. The reply triggers the next frame. Pages subscribe through `useAir`.

## WebSocket protocol

| Direction | Message |
|---|---|
| client to server | binary JPEG (max 600 KB) |
| client to server | `{"type":"config","config":{...}}` |
| server to client | `{"type":"result","hands":[...],"events":[...],"two_hand":{...}\|null,"processing_ms":n}` |
| server to client | `{"type":"error","message":"...","fatal":bool}` |

## Gesture states

- A new pose becomes stable after `debounce_ms`.
- The pen lifts as soon as the raw pose differs from the stable one, which prevents tails.
- One-time actions need `hold_ms`, fire once, then wait `cooldown_ms`.
- Pinch has hysteresis and takes priority over finger poses; custom poses come next.
- A hand missing for more than 250 ms is forgotten.

## Drawing model

A document is layers of vector objects. Undo stores document snapshots; unchanged layers are shared.
The canvas, PNG/JPG/PDF export and the SVG writer all read the same model.

## Extending

- New gesture: add a finger pattern in `gestures/definitions.py`, or create it in the Gestures page.
- New action: add it to `ACTIONS` and handle its event or state in the page.
- Another presentation app: add an adapter beside `ai/external.py`.
- Another image provider: add functions to `ai/assets.py` and routes in `api/routes.py`.

## Security

The server binds to 127.0.0.1, rejects unknown Host and Origin headers, only downloads assets from the
built-in catalogues, and leaves keyboard control off unless enabled.
