"""FastAPI backend untuk UnduhMedia — Universal Social Media Video Downloader."""

from __future__ import annotations

import logging
import os
from typing import Any
from urllib.parse import quote

from dotenv import load_dotenv
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from media_service import (
    MediaServiceError,
    extract_media_info,
    get_system_status,
    prepare_download_stream,
)
from validators import ValidationError, validate_format_id, validate_media_url

load_dotenv()

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("unduhmedia.api")


def _parse_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]


app = FastAPI(
    title="UnduhMedia API",
    description="API ekstraksi metadata dan streaming media sosial berbasis yt-dlp dan ffmpeg.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
    expose_headers=["Content-Disposition", "Content-Length", "X-Media-Filename"],
)


class InfoRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048, description="Tautan video media sosial.")


def _error_response(
    status_code: int,
    message: str,
    code: str,
    hint: str | None = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "error": {
            "code": code,
            "message": message,
        }
    }
    if hint:
        body["error"]["hint"] = hint
    return JSONResponse(status_code=status_code, content=body)


@app.exception_handler(ValidationError)
async def handle_validation_error(_: Request, exc: ValidationError) -> JSONResponse:
    return _error_response(400, str(exc), "INVALID_INPUT")


@app.exception_handler(MediaServiceError)
async def handle_media_error(_: Request, exc: MediaServiceError) -> JSONResponse:
    return _error_response(exc.status_code, exc.message, exc.code, exc.hint)


@app.exception_handler(Exception)
async def handle_unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server error: %s", exc)
    return _error_response(
        500,
        "Terjadi kesalahan internal pada server. Silakan coba beberapa saat lagi.",
        "INTERNAL_ERROR",
    )


@app.get("/")
async def root() -> dict[str, Any]:
    return {
        "service": "UnduhMedia API",
        "version": "1.0.0",
        "endpoints": {
            "health": "/api/health",
            "info": "POST /api/info",
            "download": "GET /api/download?url=...&format_id=...",
        },
    }


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return await get_system_status()


@app.post("/api/info")
async def get_media_info(payload: InfoRequest) -> dict[str, Any]:
    validated = validate_media_url(payload.url)
    return await extract_media_info(validated)


@app.get("/api/download")
async def download_media(
    url: str = Query(..., min_length=1, max_length=2048, description="Tautan video media sosial."),
    format_id: str = Query(
        default="best",
        max_length=64,
        description="ID format unduhan (contoh: video-1080, video-720, mp3-192, best).",
    ),
) -> StreamingResponse:
    validated = validate_media_url(url)
    clean_format_id = validate_format_id(format_id)
    prepared = await prepare_download_stream(validated, clean_format_id)

    headers = {
        "Content-Disposition": prepared.content_disposition,
        "X-Media-Filename": quote(prepared.filename, safe=""),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    }
    if prepared.content_length is not None:
        headers["Content-Length"] = str(prepared.content_length)

    return StreamingResponse(
        prepared.stream,
        media_type=prepared.content_type,
        headers=headers,
    )
