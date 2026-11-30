import io
import secrets
from datetime import timedelta
from pathlib import Path

import jwt
from fastapi import HTTPException
from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Screenshot, now

Image.MAX_IMAGE_PIXELS = 30_000_000


def artifact_url(screenshot_id: str | None) -> str | None:
    if screenshot_id is None:
        return None
    settings = get_settings()
    token = jwt.encode(
        {
            "sub": screenshot_id,
            "aud": "visora-artifact",
            "exp": now() + timedelta(seconds=settings.artifact_ttl_seconds),
        },
        settings.secret_key,
        algorithm="HS256",
    )
    return f"/api/v1/artifacts/{screenshot_id}?token={token}"


def artifact_path(record: Screenshot) -> Path:
    root = get_settings().artifact_dir.resolve()
    path = (root / record.object_key).resolve()
    if not path.is_relative_to(root):
        raise HTTPException(404, "Artifact not found")
    return path


def store_png(db: Session, data: bytes, organization_id: str, project_id: str) -> Screenshot:
    if not data or len(data) > get_settings().max_artifact_bytes:
        raise HTTPException(413, "PNG exceeds artifact size limit")
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format != "PNG":
                raise ValueError("Not PNG")
            width, height = image.size
            if width * height > 30_000_000:
                raise ValueError("Image dimensions exceed limits")
            image.verify()
    except (ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Invalid PNG artifact") from exc
    key = f"{organization_id}/{project_id}/{secrets.token_hex(24)}.png"
    record = Screenshot(
        organization_id=organization_id,
        project_id=project_id,
        object_key=key,
        size_bytes=len(data),
        width=width,
        height=height,
    )
    path = artifact_path(record)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as file:
        file.write(data)
    db.add(record)
    db.flush()
    return record
