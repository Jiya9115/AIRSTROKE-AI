"""Application settings, read from environment variables or backend/.env."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'airstroke.db').as_posix()}"
    hand_model_path: Path = BACKEND_DIR / "models" / "hand_landmarker.task"
    sketch_model_path: Path = BACKEND_DIR / "models" / "sketch.onnx"
    sketch_labels_path: Path = BACKEND_DIR / "models" / "sketch_labels.json"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    allowed_hosts: str = "localhost,127.0.0.1,testserver"
    # AI Horde's documented anonymous key. Not a secret; replace with your own for priority.
    ai_horde_api_key: str = "0000000000"
    ai_horde_url: str = "https://aihorde.net/api/v2"
    # Lets gestures press real keys on this computer. Off unless you turn it on.
    enable_external_control: bool = False

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def hosts(self) -> list[str]:
        return [h.strip() for h in self.allowed_hosts.split(",") if h.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
