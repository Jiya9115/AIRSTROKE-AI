"""End-to-end test in a real browser with a simulated webcam.

Usage (both servers running):
    pip install playwright opencv-python && playwright install chromium
    python scripts/e2e.py [--shots docs/screenshots]

Hand photos published with MediaPipe are downloaded, animated into a video and fed to
Chrome as its camera, so the whole chain runs: camera, WebSocket, detection, canvas.
"""
import argparse
import json
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from playwright.sync_api import Page, expect, sync_playwright

BASE = "http://localhost:5173"
ASSETS = "https://storage.googleapis.com/mediapipe-assets/"
W, H, FPS = 640, 360, 15
results: list[str] = []


def check(name: str, ok: bool) -> None:
    results.append(f"{'PASS' if ok else 'FAIL'}  {name}")
    print(results[-1], flush=True)


def photo(name: str, work: Path) -> np.ndarray:
    target = work / name
    if not target.exists():
        urllib.request.urlretrieve(ASSETS + name, target)
    image = cv2.imread(str(target))
    scale = 260 / image.shape[0]
    return cv2.resize(image, None, fx=scale, fy=scale)


def make_video(path: Path, segments: list[tuple[np.ndarray, float, int, int]]) -> None:
    """segments: (photo, seconds, start_x, end_x). Written as raw Y4M for Chrome."""
    with path.open("wb") as out:
        out.write(f"YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n".encode())
        for image, seconds, x0, x1 in segments:
            corner = np.median(image[:8, :8].reshape(-1, 3), axis=0)
            count = int(seconds * FPS)
            for i in range(count):
                frame = np.full((H, W, 3), corner, np.uint8)
                x = int(x0 + (x1 - x0) * i / max(1, count - 1))
                h, w = image.shape[:2]
                frame[60:60 + h, x:x + w] = image[: H - 60, : W - x]
                out.write(b"FRAME\n" + cv2.cvtColor(frame, cv2.COLOR_BGR2YUV_I420).tobytes())


def objects(page: Page) -> int:
    """Sum of the per-layer object counts shown in the layers panel."""
    texts = page.locator("aside span.text-xs.text-soft").all_inner_texts()
    return sum(int(t.strip("()")) for t in texts if t.startswith("(") and t.strip("()").isdigit())


def drag(page: Page, points: list[tuple[float, float]]) -> None:
    box = page.get_by_label("Drawing canvas").bounding_box()
    at = [(box["x"] + x * box["width"], box["y"] + y * box["height"]) for x, y in points]
    page.mouse.move(*at[0])
    page.mouse.down()
    for p in at[1:]:
        page.mouse.move(*p, steps=8)
    page.mouse.up()


def mouse_tests(page: Page, shots: Path | None) -> None:
    page.goto(BASE)
    expect(page.get_by_role("link", name="Get Started")).to_be_visible()
    if shots:
        page.wait_for_timeout(3200)
        page.screenshot(path=shots / "landing.png")
    page.get_by_role("link", name="Get Started").click()
    page.wait_for_timeout(600)

    drag(page, [(0.1, 0.3), (0.2, 0.15), (0.3, 0.3), (0.4, 0.2)])
    check("mouse draws a stroke", objects(page) == 1)
    page.get_by_role("button", name="Undo").click()
    check("undo removes it", objects(page) == 0)
    page.get_by_role("button", name="Redo").click()
    check("redo restores it", objects(page) == 1)

    for tool, pts in [("Rectangle", [(0.1, 0.55), (0.3, 0.8)]), ("Ellipse", [(0.38, 0.55), (0.55, 0.8)]),
                      ("Arrow", [(0.62, 0.75), (0.85, 0.55)]), ("Neon", [(0.55, 0.2), (0.65, 0.35), (0.8, 0.15)]),
                      ("Highlighter", [(0.1, 0.45), (0.5, 0.45)]), ("Spray", [(0.6, 0.4), (0.8, 0.42)])]:
        page.get_by_role("button", name=tool, exact=True).click()
        drag(page, pts)
    check("shape and brush tools add objects", objects(page) == 7)

    page.get_by_role("button", name="Text", exact=True).click()
    box = page.get_by_label("Drawing canvas").bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.62, box["y"] + box["height"] * 0.86)
    page.get_by_label("Text to insert").fill("AIRSTROKE AI")
    page.get_by_label("Text to insert").press("Enter")
    check("text is inserted", objects(page) == 8)

    page.get_by_role("button", name="Add layer").click()
    check("second layer is added", page.get_by_role("button", name="Delete layer").count() == 2)

    page.get_by_role("button", name="Pen", exact=True).click()
    page.get_by_label("Smart shapes while drawing").evaluate("e => e.closest('[hidden]') && null")
    page.get_by_role("button", name="AI assist").click()
    page.get_by_label("Smart shapes while drawing").check()
    circle = [(0.45 + 0.07 * np.cos(a), 0.2 + 0.11 * np.sin(a)) for a in np.linspace(0, 6.3, 30)]
    drag(page, circle)
    page.wait_for_timeout(1200)
    page.get_by_role("button", name="What did I draw?").click()
    page.wait_for_timeout(1200)
    # After smart shapes the stroke is geometry, so sketch recognition asks for strokes.
    page.get_by_label("Smart shapes while drawing").uncheck()
    drag(page, circle)
    page.get_by_role("button", name="What did I draw?").click()
    expect(page.locator("li", has_text="%").first).to_be_visible()
    check("sketch recognition returns predictions", True)
    page.get_by_role("button", name="Properties").click()

    page.get_by_role("button", name="Save").click()
    expect(page.get_by_text("Project saved.")).to_be_visible()
    check("project saves to the database", True)

    for fmt, magic in [("png", b"\x89PNG"), ("jpg", b"\xff\xd8"), ("svg", b"<?xml"), ("pdf", b"%PDF")]:
        page.locator("summary", has_text="Export").click()
        with page.expect_download() as info:
            page.get_by_role("button", name=fmt, exact=True).click()
        data = Path(info.value.path()).read_bytes()
        check(f"export {fmt.upper()} ({len(data) // 1024} KB)", data.startswith(magic) and len(data) > 500)
        if fmt == "png" and shots:
            (shots / "exported-artwork.png").write_bytes(data)
    if shots:
        page.screenshot(path=shots / "studio.png")

    page.get_by_role("link", name="Projects").click()
    expect(page.get_by_text("Untitled artwork").first).to_be_visible()
    if shots:
        page.screenshot(path=shots / "projects.png")
    page.get_by_role("button", name="Open").first.click()
    page.wait_for_timeout(500)
    check("saved project reopens", objects(page) >= 9)

    page.get_by_role("link", name="3D").click()
    page.wait_for_timeout(1500)
    page.get_by_role("button", name="cone", exact=True).click()
    expect(page.get_by_text("Selected cone")).to_be_visible()
    page.get_by_role("button", name="View: Perspective").click()
    expect(page.get_by_role("button", name="View: Orthographic")).to_be_visible()
    check("3D: add, select and switch projection", True)
    if shots:
        page.wait_for_timeout(800)
        page.screenshot(path=shots / "studio-3d.png")

    page.get_by_role("link", name="Present").click()
    page.get_by_role("button", name="Next slide").click()
    expect(page.get_by_test_id("slide-number")).to_have_text("2 / 3")
    check("presentation: next slide", True)
    deck = Path(tempfile.gettempdir()) / "airstroke-deck.pdf"
    from_canvas = page.evaluate("""async () => { const c = document.createElement('canvas'); c.width = 320; c.height = 180;
        c.getContext('2d').fillRect(10, 10, 100, 100); return c.toDataURL('image/png').split(',')[1]; }""")
    import base64
    png = Path(tempfile.gettempdir()) / "slide1.png"
    png.write_bytes(base64.b64decode(from_canvas))
    page.locator("input[type=file]").set_input_files(str(png))
    expect(page.get_by_test_id("slide-number")).to_have_text("1 / 1")
    check("presentation: open image slides", True)
    pdf_page = page.context.new_page()
    pdf_page.set_content("<h1>One</h1><div style='page-break-before:always'><h1>Two</h1></div>")
    pdf_page.pdf(path=deck)
    pdf_page.close()
    page.locator("input[type=file]").set_input_files(str(deck))
    expect(page.get_by_test_id("slide-number")).to_have_text("1 / 2")
    check("presentation: open PDF slides", True)

    page.get_by_role("link", name="Gestures").click()
    page.get_by_label("Action for Four fingers").select_option("clear")
    page.wait_for_timeout(900)
    page.reload()
    expect(page.get_by_label("Action for Four fingers")).to_have_value("clear")
    check("gesture mapping persists", True)
    page.get_by_label("Action for Four fingers").select_option("redo")
    if shots:
        page.screenshot(path=shots / "gestures.png")
    page.wait_for_timeout(900)


def camera_tests(page: Page, shots: Path | None) -> None:
    page.goto(f"{BASE}/studio")
    page.wait_for_timeout(600)
    before = objects(page)
    page.get_by_role("button", name="Start camera").click()
    seen: set[str] = set()
    stats = ""
    deadline = time.time() + 25
    while time.time() < deadline:
        seen.update(page.get_by_test_id("gesture-readout").inner_text().split("\n"))
        if page.get_by_test_id("stats").count():
            stats = page.get_by_test_id("stats").inner_text()
        if objects(page) > before and {"Index finger", "Closed fist"} <= {s.strip() for s in " ".join(seen).split("\t")} | seen:
            break
        page.wait_for_timeout(200)
    text = " ".join(seen)
    print("      stats:", stats)
    check("camera frames reach the backend and results return", "FPS" in stats)
    check("index finger recognised", "Index finger" in text)
    check("closed fist recognised", "Closed fist" in text)
    check("air drawing adds a stroke", objects(page) > before)
    if shots:
        page.screenshot(path=shots / "air-drawing.png")
    page.get_by_role("button", name="Stop camera").click()
    expect(page.get_by_role("button", name="Start camera")).to_be_visible()
    page.wait_for_timeout(600)
    sessions = json.loads(page.evaluate("async () => JSON.stringify(await (await fetch('/api/sessions')).json())"))
    check("session history is recorded", len(sessions) > 0)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp())
    point, fist = photo("pointing_up.jpg", work), photo("fist.jpg", work)
    video = work / "camera.y4m"
    make_video(video, [(fist, 2, 200, 200), (point, 1, 60, 60), (point, 3, 60, 340), (fist, 1.5, 340, 340)])

    errors: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=[
            "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
            f"--use-file-for-fake-video-capture={video}", "--use-gl=swiftshader", "--enable-unsafe-swiftshader",
        ])
        context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True,
                                      permissions=["camera"])
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(15_000)
        for part in (mouse_tests, camera_tests):
            try:
                part(page, args.shots)
            except Exception as exc:  # report and continue with the next group
                check(f"{part.__name__}: {str(exc)[:400]}", False)
        browser.close()
    check(f"no uncaught page errors {errors[:3]}", not errors)
    failed = [r for r in results if r.startswith("FAIL")]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
