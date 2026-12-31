"""FastAPI backend untuk UnduhMedia — Universal Social Media Video Downloader."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import quote

from dotenv import load_dotenv
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from media_service import (
    MediaServiceError,
    cleanup_stale_temp_files,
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


_CAPACITOR_ANDROID_ORIGINS = (
    "http://localhost",
    "https://localhost",
    "capacitor://localhost",
)


def _parse_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    if not origins:
        origins = ["http://localhost:5173"]
    # Origin bawaan WebView Capacitor Android selalu diizinkan agar APK dapat
    # terhubung ke backend cloud tanpa bergantung pada isi CORS_ORIGINS.
    for origin in _CAPACITOR_ANDROID_ORIGINS:
        if origin not in origins:
            origins.append(origin)
    return origins


def _parse_cors_origin_regex() -> str | None:
    raw = os.getenv("CORS_ORIGIN_REGEX", "").strip()
    if raw:
        return raw
    # Default: izinkan localhost/127.0.0.1 dan jaringan lokal (Wi-Fi HP) dengan port bebas.
    return (
        r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"
        r"|^https?://192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$"
        r"|^https?://10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$"
        r"|^https?://172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}(:\d+)?$"
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    removed = cleanup_stale_temp_files()
    if removed:
        logger.info("Membersihkan %d direktori sementara unduhan yang tertinggal.", removed)
    yield


app = FastAPI(
    title="UnduhMedia API",
    description="API ekstraksi metadata dan streaming media sosial berbasis yt-dlp dan ffmpeg.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_origin_regex=_parse_cors_origin_regex(),
    allow_credentials=False,
    allow_methods=["GET", "HEAD", "POST", "OPTIONS"],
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


@app.api_route("/api/download", methods=["GET", "HEAD"])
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


# Catch-all untuk /api/* yang tidak cocok dengan endpoint manapun. Wajib
# didaftarkan SEBELUM mount StaticFiles "/" agar path /api/* yang salah ketik
# atau salah method tidak pernah jatuh ke fallback SPA (index.html), melainkan
# selalu dijawab dengan HTTP error JSON yang konsisten.
_API_ENDPOINT_METHODS: dict[str, str] = {
    "health": "GET, HEAD",
    "info": "POST",
    "download": "GET, HEAD",
}


@app.api_route(
    "/api/{full_path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"],
    include_in_schema=False,
)
async def api_fallback(full_path: str) -> JSONResponse:
    allow = _API_ENDPOINT_METHODS.get(full_path)
    if allow is not None:
        # Path dikenal tapi method tidak cocok (mis. POST /api/download):
        # kembalikan 405 JSON dengan header Allow, bukan menyerahkan ke
        # fallback SPA.
        response = _error_response(
            405,
            f"Metode HTTP tidak didukung untuk endpoint '/api/{full_path}'.",
            "METHOD_NOT_ALLOWED",
        )
        response.headers["Allow"] = allow
        return response
    return _error_response(
        404,
        f"Endpoint API '/api/{full_path}' tidak ditemukan.",
        "NOT_FOUND",
        hint="Gunakan /api/health, POST /api/info, atau GET /api/download.",
    )


# Sajikan frontend build (frontend/dist) di root "/" bila ada. Mount didaftarkan
# paling akhir agar /api/* dan /docs tetap diprioritaskan. Bila dist tidak ada
# (mode dev/test), root "/" memakai handler JSON di atas.
_FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=_FRONTEND_DIST, html=True), name="frontend")
    logger.info("Frontend statis disajikan dari %s", _FRONTEND_DIST)
else:
    app.get("/", include_in_schema=False)(root)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
    )
