# AIRSTROKE AI

**Your Hands. Your Creativity. Your Interface.**

![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Landmarker-0097A7)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?logo=threedotjs)
![License](https://img.shields.io/badge/License-MIT-green)

A gesture interaction studio: draw in the air, edit layered artwork, manipulate 3D objects and
present slides using a webcam. Video never leaves your computer.

![Studio](docs/screenshots/studio.png)

## Features

| Area | What works |
|---|---|
| Hand tracking | Two hands, 21 landmarks each, One Euro smoothing, pinch detection, velocity, orientation, confidence threshold, debouncing, tolerance for brief detection loss |
| Gestures | Draw, move, pinch-grab, pause, tool menu, undo, redo, two-hand zoom and rotate, swipes; remappable, with custom finger poses |
| Canvas | Pencil, pen, marker, highlighter, spray, neon, eraser; shapes; text; image import; layers (hide, lock, opacity, reorder); selection; grid, snap and centre guides; zoom and pan; undo history (200 steps) |
| Export | PNG, JPG, SVG, PDF; projects saved in SQLite |
| AI assist | Shape recognition and correction, stroke smoothing, sketch recognition (33 objects), colour suggestions, image generation, icon and image search |
| 3D | Box, sphere, cylinder, cone, torus; select, move, rotate, scale; material colour; perspective and orthographic; reset |
| Presentation | PDF, images, PowerPoint (with LibreOffice); swipe navigation, laser pointer, annotation, highlighting; optional key control of other software |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser: React + TypeScript"]
    CAM[Webcam] --> ENC[Mirror + 640x360 JPEG]
    UI[Studio / 3D / Present]
  end
  subgraph Server["Python: FastAPI on 127.0.0.1"]
    DET[MediaPipe Hand Landmarker] --> ENG[One Euro + gesture engine]
    API[REST API] --> DB[(SQLite)]
    API --> AI[Shapes + sketch CNN]
  end
  ENC -- WebSocket --> DET
  ENG -- landmarks, gestures, events --> UI
  UI -- REST --> API
  API -- optional --> EXT[AI Horde / Iconify / Openverse]
```

Only one frame is in flight at a time, so a slow machine lowers the frame rate instead of building lag.
More detail: [docs/architecture.md](docs/architecture.md).

```text
backend/   app/{api,ws,tracking,gestures,ai,db,core}  migrations/  models/  scripts/  tests/
frontend/  src/{pages,components,services,stores,types,features/{drawing,gestures,studio3d,presentation}}
docs/      architecture, gesture guide, roadmap, screenshots
scripts/   e2e.py (browser test with a simulated webcam)
```

## Requirements

- Python **3.11 or 3.12** (tested on 3.12, Linux)
- Node.js **20.19+** (tested on 22)
- A webcam and Chrome, Edge or Firefox
- Windows 64-bit, Apple Silicon macOS, or Linux. Intel Macs are not supported by the pinned MediaPipe release.

## Install and run

**Windows:** double-click `setup.bat` once, then `start.bat`.

**macOS / Linux:**

```bash
./setup.sh
./start.sh
```

**Manual:**

```bash
# Terminal 1
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. The camera starts only when you press **Start camera** and allow access.

## Gestures

| Gesture | Default action |
|---|---|
| Index finger | Draw |
| Index + middle | Move cursor |
| Thumb + index pinch | Select / grab; click buttons; drag empty canvas to pan |
| Closed fist | Pause |
| Open palm (held) | Tool menu |
| Open palm (fast sideways) | Swipe: previous / next slide |
| Three fingers (held) | Undo |
| Four fingers, thumb in (held) | Redo (3D: reset object; Present: clear annotations) |
| Both hands pinching | Zoom and rotate |

Tips: face the light, keep your hand 40 to 80 cm from the camera, and show your palm to it.
See [docs/gestures.md](docs/gestures.md).

## Configuration

Copy `.env.example` to `backend/.env` if you need to change anything. **No API key is required.**

| Service | Used for | Key |
|---|---|---|
| [AI Horde](https://aihorde.net) | Image generation | Public anonymous key built in; free account optional. Volunteer-run: waits range from seconds to many minutes, and prompts are processed on strangers' computers |
| [Iconify](https://iconify.design) | Icon search | None. Each icon set has its own licence |
| [Openverse](https://openverse.org) | Openly licensed photos | None; anonymous use is rate limited |

Optional: LibreOffice (PowerPoint import), `pip install pyautogui` plus
`ENABLE_EXTERNAL_CONTROL=true` (control PowerPoint or Keynote).

## Database

SQLite is created automatically. To manage the schema with migrations: `cd backend && alembic upgrade head`.
For PostgreSQL, install `psycopg[binary]`, set `DATABASE_URL`, and run the same command.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && python -m pytest -q
cd frontend && npm test && npm run build
# With both servers running (npm run preview also works):
playwright install chromium && python scripts/e2e.py
```

The browser test animates real hand photos into a fake webcam and checks that an air-drawn stroke appears.

## Screenshots

| Air drawing with a simulated webcam | 3D workspace |
|---|---|
| ![Air drawing](docs/screenshots/air-drawing.png) | ![3D](docs/screenshots/studio-3d.png) |
| ![Gestures](docs/screenshots/gestures.png) | ![Landing](docs/screenshots/landing.png) |

**Demo:** start both servers, open the Studio, press Start camera, point to draw, hold an open palm for tools.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Camera permission was denied" | Allow the camera from the address-bar icon; use `localhost`, not an IP address |
| "Camera is in use" | Close Teams, Zoom or other camera apps |
| "Cannot reach the backend" | Check the backend terminal; port 8000 must be free |
| `pip` cannot find `mediapipe==1.5.0` | Use 64-bit Python 3.12 |
| `libGLESv2` / `libEGL` / PortAudio error on Linux | `sudo apt install libgles2 libegl1 libportaudio2` |
| Low FPS | Settings: choose 424x240 |
| Gestures flicker | Gestures page: raise Debounce or Smoothing |
| Full screen does not open from a pinch | Browsers require a real click; the slide still fills the window |

## Limitations

- Tested with a simulated webcam built from still hand photos, not yet with a live person. Swipe,
  pinch and two-hand gestures are covered by unit tests only, so expect to tune thresholds.
- Poses are rule-based: a hand seen edge-on or heavily tilted toward the camera can be misread.
- The sketch model knows 33 objects ([list](backend/models/sketch_labels.json)); test accuracy 92.8% on Quick Draw data, lower on unusual drawings.
- Canvas is large (up to 8000 x 8000), not infinite.
- While drawing below the top layer, the live preview is slower on very busy canvases.
- The 3D scene and slide annotations are not saved.
- Single local user; there is no authentication, so keep the server on 127.0.0.1.

## Roadmap and contributing

[docs/roadmap.md](docs/roadmap.md) · [CONTRIBUTING.md](CONTRIBUTING.md)

## Credits

- Inspired by [Jay-176/AirCanvas](https://github.com/Jay-176/AirCanvas); written from scratch.
- Hand landmark model: Google MediaPipe (Apache-2.0).
- Sketch model trained on [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) data (CC BY 4.0).

## License

[MIT](LICENSE)
