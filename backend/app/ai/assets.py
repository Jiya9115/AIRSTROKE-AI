"""Visual assets: AI Horde generation, with Iconify and Openverse retrieval as fallback."""
import base64

import httpx

from app.core.config import get_settings

AGENT = "AirStrokeAI:1.0:https://github.com/"


class AssetError(RuntimeError):
    pass


def _client() -> httpx.Client:
    return httpx.Client(timeout=30, headers={"Client-Agent": AGENT, "User-Agent": AGENT})


def _fail(service: str, exc: Exception) -> AssetError:
    if isinstance(exc, httpx.HTTPStatusError):
        if exc.response.status_code == 429:
            return AssetError(f"{service} is rate limiting requests. Wait a minute and try again.")
        return AssetError(f"{service} returned HTTP {exc.response.status_code}.")
    return AssetError(f"Could not reach {service}. Check your internet connection.")


def start_generation(prompt: str) -> str:
    s = get_settings()
    body = {
        "prompt": prompt,
        "params": {"width": 512, "height": 512, "steps": 20, "n": 1},
        "nsfw": False,
        "censor_nsfw": True,
        "r2": True,
    }
    try:
        with _client() as c:
            r = c.post(f"{s.ai_horde_url}/generate/async", json=body, headers={"apikey": s.ai_horde_api_key})
            r.raise_for_status()
            return str(r.json()["id"])
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise _fail("AI Horde", exc) from exc


def check_generation(job_id: str) -> dict:
    s = get_settings()
    try:
        with _client() as c:
            r = c.get(f"{s.ai_horde_url}/generate/check/{job_id}")
            r.raise_for_status()
            check = r.json()
            if check.get("faulted") or check.get("is_possible") is False:
                raise AssetError("No AI Horde worker can handle this request right now.")
            if not check.get("done"):
                return {"done": False, "wait_time": check.get("wait_time", 0),
                        "queue_position": check.get("queue_position", 0)}
            r = c.get(f"{s.ai_horde_url}/generate/status/{job_id}")
            r.raise_for_status()
            generations = r.json().get("generations") or []
            if not generations:
                raise AssetError("AI Horde finished without returning an image.")
            image = c.get(generations[0]["img"])
            image.raise_for_status()
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise _fail("AI Horde", exc) from exc
    mime = image.headers.get("content-type", "image/webp")
    return {"done": True, "image": f"data:{mime};base64,{base64.b64encode(image.content).decode()}"}


def cancel_generation(job_id: str) -> None:
    try:
        with _client() as c:
            c.delete(f"{get_settings().ai_horde_url}/generate/status/{job_id}")
    except httpx.HTTPError:
        pass


def search(query: str, source: str) -> list[dict]:
    """Return [{id, preview, url, credit}] from a free, key-less catalogue."""
    try:
        with _client() as c:
            if source == "icons":
                r = c.get("https://api.iconify.design/search", params={"query": query, "limit": 32})
                r.raise_for_status()
                out = []
                for name in r.json().get("icons", [])[:24]:
                    prefix, icon = name.split(":", 1)
                    url = f"https://api.iconify.design/{prefix}/{icon}.svg?height=512"
                    out.append({"id": name, "preview": url, "url": url, "credit": f"Iconify: {name}"})
                return out
            r = c.get("https://api.openverse.org/v1/images/",
                      params={"q": query, "page_size": 18, "mature": "false"})
            r.raise_for_status()
            return [
                {"id": i["id"], "preview": i.get("thumbnail") or i["url"], "url": i.get("thumbnail") or i["url"],
                 "credit": f"{i.get('title') or 'Untitled'} by {i.get('creator') or 'unknown'} "
                           f"({str(i.get('license', '')).upper()})"}
                for i in r.json().get("results", [])
            ]
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        raise _fail("Iconify" if source == "icons" else "Openverse", exc) from exc


ALLOWED_HOSTS = {"api.iconify.design", "api.openverse.org"}


def fetch_as_data_url(url: str) -> str:
    """Download a search result server-side so the canvas can export it (no CORS taint)."""
    parsed = httpx.URL(url)
    if parsed.scheme != "https" or parsed.host not in ALLOWED_HOSTS:
        raise AssetError("Only images from the built-in catalogues can be imported this way.")
    try:
        with _client() as c:
            r = c.get(url)
            r.raise_for_status()
    except httpx.HTTPError as exc:
        raise _fail(parsed.host, exc) from exc
    mime = r.headers.get("content-type", "").split(";")[0]
    if not mime.startswith("image/") or len(r.content) > 8_000_000:
        raise AssetError("That result is not a usable image.")
    return f"data:{mime};base64,{base64.b64encode(r.content).decode()}"
