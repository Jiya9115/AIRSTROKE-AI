"""REST API: projects, preferences, sessions, AI services and presentation support."""
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import assets, external, shapes, sketch
from app.db.database import Preference, Project, SessionRecord, get_db
from app.gestures.definitions import ACTIONS, DEFAULT_MAPPING, FINGER_GESTURES, GestureConfig

router = APIRouter(prefix="/api")
MAX_DOCUMENT_BYTES = 25_000_000


def _soffice() -> str | None:
    found = shutil.which("soffice") or shutil.which("libreoffice")
    if found:
        return found
    for path in (r"C:\Program Files\LibreOffice\program\soffice.exe",
                 "/Applications/LibreOffice.app/Contents/MacOS/soffice"):
        if Path(path).exists():
            return path
    return None


@router.get("/health")
def health() -> dict:
    return {"status": "ok", "sketch_labels": sketch.available(), "external_control": external.status(),
            "pptx_conversion": _soffice() is not None}


@router.get("/gestures")
def gestures() -> dict:
    return {"gestures": [*FINGER_GESTURES, "pinch"], "actions": ACTIONS, "default_mapping": DEFAULT_MAPPING,
            "default_config": GestureConfig().model_dump()}


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    document: dict[str, Any]
    thumbnail: str = Field("", max_length=300_000)


def _summary(p: Project) -> dict:
    return {"id": p.id, "name": p.name, "thumbnail": p.thumbnail, "object_count": p.object_count,
            "updated_at": p.updated_at.isoformat()}


def _apply(project: Project, body: ProjectIn) -> None:
    layers = body.document.get("layers")
    if not isinstance(layers, list) or not all(isinstance(l, dict) for l in layers):
        raise HTTPException(422, "document.layers must be a list of layers")
    project.name, project.document, project.thumbnail = body.name, body.document, body.thumbnail
    project.object_count = sum(len(l.get("objects", [])) for l in layers)


def _size_limit(request: Request) -> None:
    if int(request.headers.get("content-length") or 0) > MAX_DOCUMENT_BYTES:
        raise HTTPException(413, "Project is too large (25 MB limit)")


@router.get("/projects")
def list_projects(db: Session = Depends(get_db)) -> list[dict]:
    return [_summary(p) for p in db.scalars(select(Project).order_by(Project.updated_at.desc()))]


def _get(db: Session, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(404, "Project not found")
    return project


@router.get("/projects/{project_id}")
def read_project(project_id: int, db: Session = Depends(get_db)) -> dict:
    project = _get(db, project_id)
    return {**_summary(project), "document": project.document}


@router.post("/projects", status_code=201, dependencies=[Depends(_size_limit)])
def create_project(body: ProjectIn, db: Session = Depends(get_db)) -> dict:
    project = Project()
    _apply(project, body)
    db.add(project)
    db.commit()
    return _summary(project)


@router.put("/projects/{project_id}", dependencies=[Depends(_size_limit)])
def update_project(project_id: int, body: ProjectIn, db: Session = Depends(get_db)) -> dict:
    project = _get(db, project_id)
    _apply(project, body)
    db.commit()
    return _summary(project)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, db: Session = Depends(get_db)) -> Response:
    db.delete(_get(db, project_id))
    db.commit()
    return Response(status_code=204)


@router.get("/preferences/{key}")
def read_preference(key: str, db: Session = Depends(get_db)) -> dict:
    row = db.get(Preference, key[:60])
    return {"value": row.value if row else None}


class PreferenceIn(BaseModel):
    value: dict[str, Any]


@router.put("/preferences/{key}")
def write_preference(key: str, body: PreferenceIn, db: Session = Depends(get_db)) -> dict:
    db.merge(Preference(key=key[:60], value=body.value))
    db.commit()
    return {"value": body.value}


class SessionIn(BaseModel):
    mode: str = Field(max_length=30)
    duration_s: int = Field(ge=0, le=86_400)
    frames: int = Field(0, ge=0)


@router.get("/sessions")
def list_sessions(db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(SessionRecord).order_by(SessionRecord.id.desc()).limit(50))
    return [{"id": r.id, "mode": r.mode, "duration_s": r.duration_s, "frames": r.frames,
             "started_at": r.started_at.isoformat()} for r in rows]


@router.post("/sessions", status_code=201)
def add_session(body: SessionIn, db: Session = Depends(get_db)) -> dict:
    row = SessionRecord(**body.model_dump())
    db.add(row)
    db.commit()
    return {"id": row.id}


class ShapeIn(BaseModel):
    points: list[tuple[float, float]] = Field(max_length=20_000)


@router.post("/ai/shape")
def recognise_shape(body: ShapeIn) -> dict:
    return {"shape": shapes.recognize([list(p) for p in body.points])}


class SketchIn(BaseModel):
    strokes: list[list[tuple[float, float]]] = Field(min_length=1, max_length=500)


@router.post("/ai/sketch")
def recognise_sketch(body: SketchIn) -> dict:
    strokes = [[list(p) for p in s] for s in body.strokes if s]
    if not strokes:
        raise HTTPException(422, "Draw something first")
    try:
        return {"predictions": sketch.classify(strokes)}
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc


class PromptIn(BaseModel):
    prompt: str = Field(min_length=2, max_length=400)


@router.post("/ai/generate", status_code=202)
def generate(body: PromptIn) -> dict:
    try:
        return {"job_id": assets.start_generation(body.prompt)}
    except assets.AssetError as exc:
        raise HTTPException(502, str(exc)) from exc


JOB_PATTERN = r"^[0-9a-fA-F-]{8,64}$"


@router.get("/ai/generate/{job_id}")
def generation_status(job_id: str) -> dict:
    _check_job(job_id)
    try:
        return assets.check_generation(job_id)
    except assets.AssetError as exc:
        raise HTTPException(502, str(exc)) from exc


@router.delete("/ai/generate/{job_id}", status_code=204)
def cancel(job_id: str) -> Response:
    _check_job(job_id)
    assets.cancel_generation(job_id)
    return Response(status_code=204)


def _check_job(job_id: str) -> None:
    import re

    if not re.match(JOB_PATTERN, job_id):
        raise HTTPException(422, "Invalid job id")


@router.get("/ai/search")
def search(q: str = Query(min_length=2, max_length=100), source: Literal["icons", "images"] = "icons") -> dict:
    try:
        return {"results": assets.search(q, source)}
    except assets.AssetError as exc:
        raise HTTPException(502, str(exc)) from exc


class ImportIn(BaseModel):
    url: str = Field(max_length=600)


@router.post("/ai/import")
def import_asset(body: ImportIn) -> dict:
    try:
        return {"image": assets.fetch_as_data_url(body.url)}
    except assets.AssetError as exc:
        raise HTTPException(502, str(exc)) from exc


@router.post("/presentation/convert")
def convert_presentation(file: UploadFile) -> Response:
    """PPT/PPTX/ODP -> PDF using a local LibreOffice installation."""
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in {".ppt", ".pptx", ".odp"}:
        raise HTTPException(415, "Upload a .ppt, .pptx or .odp file")
    soffice = _soffice()
    if soffice is None:
        raise HTTPException(503, "LibreOffice is not installed. Export your slides as PDF and open that instead.")
    data = file.file.read(50_000_001)
    if len(data) > 50_000_000:
        raise HTTPException(413, "File is larger than 50 MB")
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / f"deck{suffix}"
        source.write_bytes(data)
        profile = (Path(tmp) / "profile").as_uri()
        try:
            subprocess.run(
                [soffice, f"-env:UserInstallation={profile}", "--headless", "--convert-to", "pdf",
                 "--outdir", tmp, str(source)],
                check=True, capture_output=True, timeout=120,
            )
            pdf = (Path(tmp) / "deck.pdf").read_bytes()
        except (subprocess.SubprocessError, OSError) as exc:
            raise HTTPException(500, "LibreOffice could not convert this file") from exc
    return Response(pdf, media_type="application/pdf")


class CommandIn(BaseModel):
    command: Literal["next", "previous", "start", "stop"]


@router.post("/presentation/external")
def external_command(body: CommandIn) -> dict:
    try:
        external.send(body.command)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    return {"sent": body.command}
