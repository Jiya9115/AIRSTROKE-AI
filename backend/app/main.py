"""FastAPI entry point: uvicorn app.main:app"""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from app.api.routes import router as api_router
from app.core.config import get_settings
from app.db.database import init_db
from app.ws.tracking import router as ws_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(title="AIRSTROKE AI", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().origins, allow_methods=["*"], allow_headers=["*"])
# Local app: refusing other Host names blocks DNS-rebinding attacks from websites.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
app.include_router(api_router)
app.include_router(ws_router)
