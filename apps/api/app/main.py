import json
import logging
import secrets
import time
from collections import defaultdict, deque
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from app.api.routes import router
from app.core.config import get_settings
from app.core.database import engine

settings = get_settings()
app = FastAPI(
    title="Visora API", version="0.1.0", description="Visual confidence in every release."
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(router)
logger = logging.getLogger("visora.requests")
logger.setLevel(logging.INFO)
if not logger.handlers:
    logger.addHandler(logging.StreamHandler())
logger.propagate = False
limits: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def request_controls(request: Request, call_next: RequestResponseEndpoint) -> Response:
    started = time.monotonic()
    correlation = secrets.token_hex(12)
    # Development safeguard. A shared gateway limiter is required for a multi-replica deployment.
    if request.url.path.startswith("/api/v1/auth/"):
        key = request.client.host if request.client else "unknown"
        events = limits[key]
        while events and events[0] < started - 60:
            events.popleft()
        if len(events) >= 20:
            return JSONResponse(
                {"error": {"code": "rate_limited", "message": "Try again later"}},
                status_code=429,
                headers={"Retry-After": "60"},
            )
        events.append(started)
    response = await call_next(request)
    response.headers["X-Request-ID"] = correlation
    response.headers["X-Content-Type-Options"] = "nosniff"
    # Deliberately exclude URLs/query strings, tokens, request bodies, and worker errors.
    logger.info(
        json.dumps(
            {
                "event": "request",
                "request_id": correlation,
                "method": request.method,
                "status": response.status_code,
                "duration_ms": round((time.monotonic() - started) * 1000),
            }
        )
    )
    return response


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": str(exc.status_code), "message": exc.detail}},
        status_code=exc.status_code,
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Pydantic input values can include passwords; never echo them.
    details = [
        {"field": ".".join(map(str, error["loc"])), "message": error["msg"]}
        for error in exc.errors()
    ]
    return JSONResponse(
        {"error": {"code": "validation_error", "message": "Invalid request", "details": details}},
        status_code=422,
    )


@app.exception_handler(IntegrityError)
@app.exception_handler(StaleDataError)
async def conflict_error(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": "conflict", "message": "Resource changed or already exists"}},
        status_code=409,
    )


@app.get("/health/live")
def live() -> dict[str, str]:
    return {"status": "ok", "service": "visora-api"}


@app.get("/health/ready")
def ready() -> dict[str, Any]:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1 FROM alembic_version"))
    except Exception as exc:
        raise HTTPException(503, "Database or migrations unavailable") from exc
    return {"status": "ok", "auth_mode": settings.auth_mode, "billing_enabled": False}
