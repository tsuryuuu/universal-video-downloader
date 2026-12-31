"""Layanan ekstraksi metadata dan streaming media berbasis yt-dlp dan ffmpeg."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, AsyncIterator, Optional

from validators import (
    ValidatedUrl,
    build_content_disposition,
    parse_audio_bitrate,
    parse_video_height,
    sanitize_filename,
)

logger = logging.getLogger("unduhmedia.media")

CHUNK_SIZE = 64 * 1024  # 64 KB per chunk untuk streaming hemat RAM
DEFAULT_INFO_TIMEOUT = int(os.getenv("YTDLP_INFO_TIMEOUT", "45"))
DEFAULT_DOWNLOAD_TIMEOUT = int(os.getenv("YTDLP_DOWNLOAD_TIMEOUT", "1800"))
STDERR_MAX_BYTES = 16 * 1024
FFMPEG_THREADS = max(1, int(os.getenv("FFMPEG_THREADS", "2")))
TEMP_DIR_PREFIX = "unduhmedia_"
STALE_TEMP_MAX_AGE = int(os.getenv("TEMP_CLEANUP_MAX_AGE", "3600"))
PARTIAL_FILE_PATTERNS = ("*.part", "*.ytdl", "*.temp.*")

STANDARD_VIDEO_TIERS: tuple[tuple[int, str], ...] = (
    (2160, "2160p (4K)"),
    (1440, "1440p (2K)"),
    (1080, "1080p (Full HD)"),
    (720, "720p (HD)"),
    (480, "480p (SD)"),
    (360, "360p"),
    (240, "240p"),
)

AUDIO_MP3_TIERS: tuple[tuple[int, str, str], ...] = (
    (320, "320 kbps", "Kualitas Terbaik"),
    (192, "192 kbps", "Kualitas Standar"),
    (128, "128 kbps", "Hemat Ukuran"),
)


class MediaServiceError(RuntimeError):
    """Error terklasifikasi dengan status HTTP dan pesan ramah bahasa Indonesia."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 502,
        code: str = "EXTRACTION_FAILED",
        hint: Optional[str] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.hint = hint


@dataclass
class PreparedDownload:
    stream: AsyncIterator[bytes]
    filename: str
    content_type: str
    content_disposition: str
    content_length: Optional[int] = None


def _resolve_ytdlp_cmd() -> list[str]:
    """Menemukan binary yt-dlp atau fallback ke modul Python saat ini."""
    custom = os.getenv("YTDLP_BINARY")
    if custom:
        found = shutil.which(custom) or (custom if Path(custom).is_file() else None)
        if found:
            return [found]

    binary = shutil.which("yt-dlp")
    if binary:
        return [binary]

    try:
        import yt_dlp  # noqa: F401

        return [sys.executable, "-m", "yt_dlp"]
    except ImportError:
        return []


def _resolve_ffmpeg_binary() -> Optional[str]:
    custom = os.getenv("FFMPEG_BINARY")
    if custom:
        found = shutil.which(custom) or (custom if Path(custom).is_file() else None)
        if found:
            return found
    return shutil.which("ffmpeg")


def _cookies_args() -> list[str]:
    cookies_file = os.getenv("YTDLP_COOKIES_FILE", "").strip()
    if cookies_file and Path(cookies_file).is_file():
        return ["--cookies", cookies_file]
    return []


def _ffmpeg_thread_args() -> list[str]:
    """Membatasi jumlah thread CPU ffmpeg agar sistem lokal tidak freeze."""
    return ["-threads", str(FFMPEG_THREADS)]


def cleanup_partial_files(directory: Path) -> int:
    """Menghapus file sisa unduhan tidak lengkap (.part/.ytdl/.temp.*) di direktori."""
    removed = 0
    if not directory.is_dir():
        return removed
    for pattern in PARTIAL_FILE_PATTERNS:
        for path in directory.glob(pattern):
            try:
                if path.is_file():
                    path.unlink()
                    removed += 1
            except OSError:
                continue
    return removed


def cleanup_stale_temp_files(max_age_seconds: int = STALE_TEMP_MAX_AGE) -> int:
    """Membersihkan direktori sementara unduhan yang tertinggal (mis. akibat force restart)."""
    temp_root = Path(tempfile.gettempdir())
    removed = 0
    now = time.time()
    try:
        entries = list(temp_root.glob(f"{TEMP_DIR_PREFIX}*"))
    except OSError:
        return removed
    for entry in entries:
        try:
            if not entry.is_dir():
                continue
            newest = max(
                (p.stat().st_mtime for p in entry.rglob("*")),
                default=entry.stat().st_mtime,
            )
            if now - newest < max_age_seconds:
                continue
            shutil.rmtree(entry, ignore_errors=True)
            removed += 1
        except OSError:
            continue
    return removed


async def _read_command_version(cmd: list[str]) -> Optional[str]:
    if not cmd:
        return None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            "--version",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=5)
        if proc.returncode == 0 and stdout:
            return stdout.decode("utf-8", errors="ignore").splitlines()[0].strip()
    except (OSError, asyncio.TimeoutError):
        return None
    return None


async def _read_ffmpeg_version(binary: Optional[str]) -> Optional[str]:
    if not binary:
        return None
    try:
        proc = await asyncio.create_subprocess_exec(
            binary,
            "-version",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=5)
        if proc.returncode == 0 and stdout:
            first_line = stdout.decode("utf-8", errors="ignore").splitlines()[0].strip()
            match = re.search(r"ffmpeg version\s+(\S+)", first_line)
            return match.group(1) if match else first_line[:48]
    except (OSError, asyncio.TimeoutError):
        return None
    return None


async def get_system_status() -> dict[str, Any]:
    """Memeriksa ketersediaan yt-dlp dan ffmpeg di server."""
    ytdlp_cmd = _resolve_ytdlp_cmd()
    ffmpeg_bin = _resolve_ffmpeg_binary()
    ytdlp_ver, ffmpeg_ver = await asyncio.gather(
        _read_command_version(ytdlp_cmd),
        _read_ffmpeg_version(ffmpeg_bin),
    )
    return {
        "status": "ok" if ytdlp_ver else "degraded",
        "yt_dlp": {
            "available": bool(ytdlp_ver),
            "version": ytdlp_ver,
        },
        "ffmpeg": {
            "available": bool(ffmpeg_ver),
            "version": ffmpeg_ver,
        },
    }


def _classify_ytdlp_error(stderr_text: str, platform_label: str) -> MediaServiceError:
    """Menerjemahkan pesan error teknis yt-dlp menjadi pesan bahasa Indonesia yang ramah."""
    lower = (stderr_text or "").lower()

    if any(
        k in lower
        for k in (
            "private video",
            "this video is private",
            "login required",
            "sign in to confirm",
            "requested content is not available, rate-limit",
            "cookies",
            "not available for this account",
            "only available to registered",
            "requires authentication",
            "you need to log in",
        )
    ):
        return MediaServiceError(
            f"Konten {platform_label} ini bersifat privat, dibatasi login, atau membutuhkan autentikasi.",
            status_code=403,
            code="PRIVATE_OR_AUTH_REQUIRED",
            hint="Pastikan tautan berasal dari postingan publik yang dapat dibuka tanpa login.",
        )

    if any(k in lower for k in ("age-restricted", "confirm your age", "inappropriate for some users")):
        return MediaServiceError(
            "Konten ini dibatasi usia sehingga tidak dapat diakses secara langsung.",
            status_code=403,
            code="AGE_RESTRICTED",
            hint="Coba gunakan tautan video lain yang bersifat publik dan tidak dibatasi usia.",
        )

    if any(
        k in lower
        for k in (
            "video unavailable",
            "has been removed",
            "does not exist",
            "no video could be found",
            "status not found",
            "http error 404",
            "404 not found",
            "unable to locate",
            "this post may not be available",
            "there is no video in this post",
        )
    ):
        return MediaServiceError(
            f"Video atau postingan {platform_label} tidak ditemukan, telah dihapus, atau tidak mengandung media video.",
            status_code=404,
            code="MEDIA_NOT_FOUND",
            hint="Periksa kembali apakah tautan benar dan postingan masih tersedia.",
        )

    if any(k in lower for k in ("geo-restricted", "not available in your country", "blocked in your country")):
        return MediaServiceError(
            "Video ini dibatasi wilayah (geo-blocked) sehingga tidak dapat diakses dari server ini.",
            status_code=403,
            code="GEO_BLOCKED",
            hint="Platform membatasi akses video ini berdasarkan lokasi geografis.",
        )

    if any(k in lower for k in ("http error 429", "too many requests", "rate limit", "rate-limit")):
        return MediaServiceError(
            f"Permintaan ke {platform_label} sedang dibatasi sementara (rate limit).",
            status_code=429,
            code="RATE_LIMITED",
            hint="Tunggu beberapa saat lalu coba lagi.",
        )

    if any(
        k in lower
        for k in (
            "unable to extract",
            "unsupported url",
            "signature extraction",
            "nsig",
            "http error 403",
            "please report this issue",
            "extractor",
            "failed to parse json",
        )
    ):
        return MediaServiceError(
            f"Gagal mengekstrak media dari {platform_label}. Struktur platform kemungkinan berubah atau yt-dlp perlu diperbarui.",
            status_code=502,
            code="YTDLP_OUTDATED",
            hint="Administrator server disarankan menjalankan: yt-dlp -U atau pip install -U yt-dlp",
        )

    if "ffmpeg" in lower and ("not found" in lower or "not installed" in lower):
        return MediaServiceError(
            "Komponen ffmpeg belum terpasang di server untuk memproses format ini.",
            status_code=500,
            code="FFMPEG_MISSING",
            hint="Pasang ffmpeg di server Linux dengan perintah: sudo apt-get install -y ffmpeg",
        )

    if any(k in lower for k in ("timed out", "connection reset", "temporary failure in name resolution", "network is unreachable")):
        return MediaServiceError(
            f"Koneksi ke {platform_label} terputus atau melewati batas waktu.",
            status_code=504,
            code="NETWORK_ERROR",
            hint="Periksa koneksi internet server lalu coba beberapa saat lagi.",
        )

    return MediaServiceError(
        f"Tidak dapat memproses tautan {platform_label} saat ini.",
        status_code=502,
        code="EXTRACTION_FAILED",
        hint="Pastikan tautan valid, bersifat publik, dan yt-dlp pada server sudah versi terbaru.",
    )


async def _terminate_process(proc: Optional[asyncio.subprocess.Process]) -> None:
    if not proc or proc.returncode is not None:
        return
    try:
        proc.terminate()
        await asyncio.wait_for(proc.wait(), timeout=3)
    except (ProcessLookupError, asyncio.TimeoutError):
        try:
            proc.kill()
            await proc.wait()
        except ProcessLookupError:
            pass


def _estimate_filesize(fmt: dict[str, Any], duration: Optional[float]) -> Optional[int]:
    size = fmt.get("filesize") or fmt.get("filesize_approx")
    if isinstance(size, (int, float)) and size > 0:
        return int(size)
    tbr = fmt.get("tbr")
    if duration and isinstance(tbr, (int, float)) and tbr > 0:
        return int((tbr * 1000 / 8) * duration)
    return None


def _select_best_audio_format(raw_formats: list[dict[str, Any]], duration: Optional[float]) -> Optional[dict[str, Any]]:
    candidates = [
        f
        for f in raw_formats
        if f.get("acodec") not in (None, "none") and f.get("vcodec") in (None, "none")
    ]
    if not candidates:
        return None
    candidates.sort(
        key=lambda f: (
            1 if f.get("ext") == "m4a" else 0,
            float(f.get("abr") or f.get("tbr") or 0),
        ),
        reverse=True,
    )
    best = candidates[0]
    return {
        "format": best,
        "filesize": _estimate_filesize(best, duration),
    }


def _video_tier_for_dimensions(width: Optional[int], height: Optional[int]) -> Optional[int]:
    if not height or height <= 0:
        return None
    # Untuk video vertikal (mis. 1080x1920), gunakan sisi pendek sebagai standar label resolusi
    if width and width > 0 and height > width:
        reference = width
    else:
        reference = height

    for tier_val, _ in STANDARD_VIDEO_TIERS:
        if reference >= tier_val - 40:
            return tier_val
    return None


def _build_format_options(
    raw_formats: list[dict[str, Any]],
    duration: Optional[float],
    ffmpeg_available: bool,
) -> list[dict[str, Any]]:
    """Menyusun daftar opsi kualitas MP4 dan MP3 yang bersih dan tidak duplikat."""
    best_audio = _select_best_audio_format(raw_formats, duration)
    best_audio_size = best_audio["filesize"] if best_audio else None

    video_candidates = [
        f
        for f in raw_formats
        if f.get("vcodec") not in (None, "none") and f.get("height")
    ]

    # Pilih kandidat terbaik per tier resolusi
    best_by_tier: dict[int, dict[str, Any]] = {}
    for fmt in video_candidates:
        width = int(fmt.get("width") or 0) or None
        height = int(fmt.get("height") or 0)
        tier = _video_tier_for_dimensions(width, height)
        if not tier:
            continue

        has_audio = fmt.get("acodec") not in (None, "none")
        # Lewati video tanpa audio jika ffmpeg tidak ada (agar unduhan selalu punya suara)
        if not has_audio and not ffmpeg_available:
            continue

        vcodec = str(fmt.get("vcodec") or "").lower()
        is_h264 = vcodec.startswith("avc") or "h264" in vcodec
        is_mp4 = (fmt.get("ext") or "").lower() == "mp4"
        fps = float(fmt.get("fps") or 0)
        tbr = float(fmt.get("tbr") or fmt.get("vbr") or 0)

        score = (
            1 if has_audio else 0,
            1 if is_mp4 else 0,
            1 if is_h264 else 0,
            1 if fps >= 50 else 0,
            tbr,
        )

        existing = best_by_tier.get(tier)
        if existing is None or score > existing["score"]:
            size = _estimate_filesize(fmt, duration)
            if not has_audio and size and best_audio_size:
                size += best_audio_size
            best_by_tier[tier] = {
                "score": score,
                "fmt": fmt,
                "has_audio": has_audio,
                "size": size,
                "height": height,
                "width": width,
                "fps": int(round(fps)) if fps else None,
                "is_mp4": is_mp4,
            }

    options: list[dict[str, Any]] = []
    tier_labels = dict(STANDARD_VIDEO_TIERS)

    for tier, _ in STANDARD_VIDEO_TIERS:
        entry = best_by_tier.get(tier)
        if not entry:
            continue
        fmt = entry["fmt"]
        width = entry["width"]
        height = entry["height"]
        # Gunakan format_id khusus tinggi agar video vertikal (mis. 1080x1920) tidak salah terpotong
        actual_h = height
        requires_merge = not entry["has_audio"]
        options.append(
            {
                "format_id": f"video-{actual_h}" if requires_merge or entry["is_mp4"] else str(fmt.get("format_id", "best")),
                "type": "video",
                "ext": "mp4",
                "quality": tier_labels[tier],
                "resolution": f"{width}×{height}" if width and height else f"{tier}p",
                "height": tier,
                "fps": entry["fps"],
                "filesize": entry["size"],
                "has_audio": True,
                "requires_merge": requires_merge,
                "note": "Video + Audio" if not requires_merge else "Video HD + Audio (Gabung FFmpeg)",
                "recommended": tier == 1080 or (1080 not in best_by_tier and tier == 720),
            }
        )

    # Fallback jika platform hanya mengembalikan satu stream tanpa info resolusi standar
    if not options:
        fallback_size = _estimate_filesize(raw_formats[0], duration) if raw_formats else None
        options.append(
            {
                "format_id": "best",
                "type": "video",
                "ext": "mp4",
                "quality": "Kualitas Terbaik (MP4)",
                "resolution": "Otomatis",
                "height": None,
                "fps": None,
                "filesize": fallback_size,
                "has_audio": True,
                "requires_merge": False,
                "note": "Kualitas asli terbaik dari platform",
                "recommended": True,
            }
        )
    elif not any(opt["recommended"] for opt in options):
        options[0]["recommended"] = True

    # Tambahkan pilihan Audio Only (MP3)
    for bitrate, label, note in AUDIO_MP3_TIERS:
        approx_size = int((bitrate * 1000 / 8) * duration) if duration else None
        options.append(
            {
                "format_id": f"mp3-{bitrate}",
                "type": "audio",
                "ext": "mp3",
                "quality": f"Audio MP3 {label}",
                "resolution": label,
                "height": None,
                "fps": None,
                "filesize": approx_size,
                "has_audio": True,
                "requires_merge": False,
                "note": note if ffmpeg_available else "Membutuhkan ffmpeg di server",
                "recommended": bitrate == 192,
                "available": ffmpeg_available,
            }
        )

    return options


def _pick_best_thumbnail(info: dict[str, Any]) -> Optional[str]:
    thumb = info.get("thumbnail")
    if isinstance(thumb, str) and thumb.startswith(("http://", "https://")):
        return thumb
    thumbnails = info.get("thumbnails")
    if isinstance(thumbnails, list):
        valid = [
            t
            for t in thumbnails
            if isinstance(t, dict) and isinstance(t.get("url"), str) and t["url"].startswith(("http://", "https://"))
        ]
        if valid:
            valid.sort(key=lambda t: (int(t.get("width") or 0) * int(t.get("height") or 0)), reverse=True)
            return valid[0]["url"]
    return None


async def extract_media_info(validated: ValidatedUrl) -> dict[str, Any]:
    """Mengambil metadata video/audio melalui yt-dlp --dump-single-json."""
    ytdlp_cmd = _resolve_ytdlp_cmd()
    if not ytdlp_cmd:
        raise MediaServiceError(
            "Engine yt-dlp belum terpasang di server.",
            status_code=500,
            code="YTDLP_MISSING",
            hint="Pasang yt-dlp dengan: pip install -U yt-dlp",
        )

    ffmpeg_available = _resolve_ffmpeg_binary() is not None

    cmd = [
        *ytdlp_cmd,
        "--dump-single-json",
        "--no-playlist",
        "--no-warnings",
        "--skip-download",
        "--no-exec",
        "--no-color",
        "--socket-timeout",
        "15",
        *_cookies_args(),
        "--",
        validated.url,
    ]

    proc: Optional[asyncio.subprocess.Process] = None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(
            proc.communicate(), timeout=DEFAULT_INFO_TIMEOUT
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        raise MediaServiceError(
            f"Waktu pemrosesan tautan {validated.platform_label} habis.",
            status_code=504,
            code="TIMEOUT",
            hint="Server platform sedang lambat merespons. Silakan coba lagi.",
        ) from exc
    except OSError as exc:
        raise MediaServiceError(
            "Gagal menjalankan engine yt-dlp di server.",
            status_code=500,
            code="EXEC_ERROR",
        ) from exc

    if proc.returncode != 0:
        err_text = (stderr or b"").decode("utf-8", errors="ignore")
        logger.warning("yt-dlp info failed (%s): %s", validated.platform, err_text[:500])
        raise _classify_ytdlp_error(err_text, validated.platform_label)

    try:
        payload = json.loads((stdout or b"").decode("utf-8", errors="replace"))
    except json.JSONDecodeError as exc:
        raise MediaServiceError(
            "Data metadata dari platform tidak valid atau tidak lengkap.",
            status_code=502,
            code="INVALID_METADATA",
            hint="Coba perbarui yt-dlp ke versi terbaru.",
        ) from exc

    # Jika hasil berupa playlist/carousel, ambil entri pertama
    if payload.get("_type") == "playlist" and payload.get("entries"):
        first = next((item for item in payload["entries"] if isinstance(item, dict)), None)
        if not first:
            raise MediaServiceError(
                f"Tidak ditemukan media video pada tautan {validated.platform_label}.",
                status_code=404,
                code="MEDIA_NOT_FOUND",
            )
        payload = first

    duration = payload.get("duration")
    duration_sec = int(round(duration)) if isinstance(duration, (int, float)) and duration >= 0 else None
    raw_formats = payload.get("formats") or []
    if not isinstance(raw_formats, list):
        raw_formats = []

    options = _build_format_options(raw_formats, duration_sec, ffmpeg_available)

    uploader = (
        payload.get("uploader")
        or payload.get("channel")
        or payload.get("creator")
        or payload.get("uploader_id")
        or "Kreator tidak diketahui"
    )
    title = (payload.get("title") or "Video Media Sosial").strip()

    return {
        "id": str(payload.get("id") or ""),
        "title": title,
        "platform": validated.platform,
        "platform_label": validated.platform_label,
        "uploader": str(uploader),
        "uploader_url": payload.get("uploader_url") or payload.get("channel_url"),
        "duration": duration_sec,
        "thumbnail": _pick_best_thumbnail(payload),
        "view_count": payload.get("view_count") if isinstance(payload.get("view_count"), int) else None,
        "upload_date": payload.get("upload_date"),
        "webpage_url": validated.url,
        "ffmpeg_available": ffmpeg_available,
        "formats": options,
    }


def _video_selector_for_format_id(format_id: str, ffmpeg_available: bool) -> str:
    height = parse_video_height(format_id)
    if height:
        if ffmpeg_available:
            return (
                f"bestvideo[ext=mp4][height<={height}]+bestaudio[ext=m4a]/"
                f"bestvideo[height<={height}]+bestaudio/"
                f"best[ext=mp4][height<={height}]/"
                f"best[height<={height}]/"
                f"best[ext=mp4]/best"
            )
        return f"best[ext=mp4][height<={height}]/best[height<={height}]/best[ext=mp4]/best"

    if format_id == "best":
        if ffmpeg_available:
            return "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
        return "best[ext=mp4]/best"

    return format_id


async def _fetch_quick_title(validated: ValidatedUrl, ytdlp_cmd: list[str]) -> str:
    cmd = [
        *ytdlp_cmd,
        "--no-playlist",
        "--no-warnings",
        "--no-exec",
        "--skip-download",
        "--print",
        "%(title)s",
        "--socket-timeout",
        "10",
        *_cookies_args(),
        "--",
        validated.url,
    ]
    proc: Optional[asyncio.subprocess.Process] = None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=15)
        if proc.returncode == 0 and stdout:
            title = stdout.decode("utf-8", errors="ignore").splitlines()[0].strip()
            if title:
                return title
    except (OSError, asyncio.TimeoutError):
        await _terminate_process(proc)
    return f"{validated.platform}-media"


async def prepare_download_stream(validated: ValidatedUrl, format_id: str) -> PreparedDownload:
    """Menyiapkan stream unduhan video (MP4) atau audio (MP3) langsung ke browser."""
    ytdlp_cmd = _resolve_ytdlp_cmd()
    if not ytdlp_cmd:
        raise MediaServiceError(
            "Engine yt-dlp belum terpasang di server.",
            status_code=500,
            code="YTDLP_MISSING",
            hint="Pasang yt-dlp dengan: pip install -U yt-dlp",
        )

    ffmpeg_bin = _resolve_ffmpeg_binary()
    ffmpeg_available = ffmpeg_bin is not None
    mp3_bitrate = parse_audio_bitrate(format_id)

    title = await _fetch_quick_title(validated, ytdlp_cmd)

    if mp3_bitrate is not None:
        if not ffmpeg_bin:
            raise MediaServiceError(
                "Konversi audio ke MP3 membutuhkan ffmpeg di server.",
                status_code=500,
                code="FFMPEG_MISSING",
                hint="Pasang ffmpeg di server Linux dengan perintah: sudo apt-get install -y ffmpeg",
            )
        filename = sanitize_filename(title, "mp3")
        return await _stream_mp3_pipe(
            validated=validated,
            ytdlp_cmd=ytdlp_cmd,
            ffmpeg_bin=ffmpeg_bin,
            bitrate=mp3_bitrate,
            filename=filename,
        )

    filename = sanitize_filename(title, "mp4")
    selector = _video_selector_for_format_id(format_id, ffmpeg_available)

    # Jika format tidak membutuhkan merge (single stream progressive) atau ffmpeg absen,
    # coba alirkan langsung dari stdout yt-dlp; jika perlu merge MP4, gunakan temp dir yang otomatis dihapus.
    if ffmpeg_available and ("+" in selector):
        return await _stream_merged_mp4(
            validated=validated,
            ytdlp_cmd=ytdlp_cmd,
            ffmpeg_bin=ffmpeg_bin,
            selector=selector,
            filename=filename,
        )

    return await _stream_direct_video(
        validated=validated,
        ytdlp_cmd=ytdlp_cmd,
        selector=selector,
        filename=filename,
    )


async def _stream_mp3_pipe(
    *,
    validated: ValidatedUrl,
    ytdlp_cmd: list[str],
    ffmpeg_bin: str,
    bitrate: int,
    filename: str,
) -> PreparedDownload:
    """Streaming audio murni: yt-dlp -> pipe -> ffmpeg (MP3) -> HTTP response tanpa file sementara."""
    ytdlp_args = [
        *ytdlp_cmd,
        "--no-playlist",
        "--no-warnings",
        "--no-exec",
        "--no-part",
        "--no-progress",
        "--socket-timeout",
        "20",
        "-f",
        "bestaudio/best",
        "-o",
        "-",
        *_cookies_args(),
        "--",
        validated.url,
    ]
    ffmpeg_args = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        *_ffmpeg_thread_args(),
        "-i",
        "pipe:0",
        "-vn",
        "-c:a",
        "libmp3lame",
        "-compression_level",
        "2",
        "-b:a",
        f"{bitrate}k",
        "-ar",
        "44100",
        "-f",
        "mp3",
        "pipe:1",
    ]

    yt_proc = await asyncio.create_subprocess_exec(
        *ytdlp_args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    ff_proc = await asyncio.create_subprocess_exec(
        *ffmpeg_args,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    stderr_buffer = bytearray()

    async def pump_audio() -> None:
        try:
            assert yt_proc.stdout is not None and ff_proc.stdin is not None
            while True:
                chunk = await yt_proc.stdout.read(CHUNK_SIZE)
                if not chunk:
                    break
                ff_proc.stdin.write(chunk)
                await ff_proc.stdin.drain()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            if ff_proc.stdin and not ff_proc.stdin.is_closing():
                try:
                    ff_proc.stdin.close()
                except Exception:
                    pass
            if yt_proc.stderr:
                rem = await yt_proc.stderr.read(STDERR_MAX_BYTES)
                stderr_buffer.extend(rem[:STDERR_MAX_BYTES])

    pump_task = asyncio.create_task(pump_audio())

    # Baca chunk pertama terlebih dahulu agar error yt-dlp dapat dikembalikan sebagai status HTTP JSON
    try:
        assert ff_proc.stdout is not None
        first_chunk = await asyncio.wait_for(ff_proc.stdout.read(CHUNK_SIZE), timeout=45)
    except asyncio.TimeoutError as exc:
        pump_task.cancel()
        await _terminate_process(yt_proc)
        await _terminate_process(ff_proc)
        raise MediaServiceError(
            "Waktu persiapan streaming audio habis.",
            status_code=504,
            code="TIMEOUT",
        ) from exc

    if not first_chunk:
        await pump_task
        await _terminate_process(yt_proc)
        await _terminate_process(ff_proc)
        ff_err = (await ff_proc.stderr.read(STDERR_MAX_BYTES)) if ff_proc.stderr else b""
        combined_err = (bytes(stderr_buffer) + b"\n" + ff_err).decode("utf-8", errors="ignore")
        raise _classify_ytdlp_error(combined_err, validated.platform_label)

    async def body_stream() -> AsyncIterator[bytes]:
        try:
            yield first_chunk
            assert ff_proc.stdout is not None
            while True:
                chunk = await asyncio.wait_for(
                    ff_proc.stdout.read(CHUNK_SIZE), timeout=DEFAULT_DOWNLOAD_TIMEOUT
                )
                if not chunk:
                    break
                yield chunk
        finally:
            if not pump_task.done():
                pump_task.cancel()
            await _terminate_process(yt_proc)
            await _terminate_process(ff_proc)

    return PreparedDownload(
        stream=body_stream(),
        filename=filename,
        content_type="audio/mpeg",
        content_disposition=build_content_disposition(filename),
    )


async def _stream_direct_video(
    *,
    validated: ValidatedUrl,
    ytdlp_cmd: list[str],
    selector: str,
    filename: str,
) -> PreparedDownload:
    """Streaming video single-file langsung dari stdout yt-dlp tanpa file sementara."""
    cmd = [
        *ytdlp_cmd,
        "--no-playlist",
        "--no-warnings",
        "--no-exec",
        "--no-part",
        "--no-progress",
        "--socket-timeout",
        "20",
        "-f",
        selector,
        "-o",
        "-",
        *_cookies_args(),
        "--",
        validated.url,
    ]

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    try:
        assert proc.stdout is not None
        first_chunk = await asyncio.wait_for(proc.stdout.read(CHUNK_SIZE), timeout=45)
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        raise MediaServiceError(
            "Waktu persiapan streaming video habis.",
            status_code=504,
            code="TIMEOUT",
        ) from exc

    if not first_chunk:
        err_bytes = (await proc.stderr.read(STDERR_MAX_BYTES)) if proc.stderr else b""
        await _terminate_process(proc)
        raise _classify_ytdlp_error(
            err_bytes.decode("utf-8", errors="ignore"), validated.platform_label
        )

    async def body_stream() -> AsyncIterator[bytes]:
        try:
            yield first_chunk
            assert proc.stdout is not None
            while True:
                chunk = await asyncio.wait_for(
                    proc.stdout.read(CHUNK_SIZE), timeout=DEFAULT_DOWNLOAD_TIMEOUT
                )
                if not chunk:
                    break
                yield chunk
        finally:
            await _terminate_process(proc)

    return PreparedDownload(
        stream=body_stream(),
        filename=filename,
        content_type="video/mp4",
        content_disposition=build_content_disposition(filename),
    )


async def _stream_merged_mp4(
    *,
    validated: ValidatedUrl,
    ytdlp_cmd: list[str],
    ffmpeg_bin: str,
    selector: str,
    filename: str,
) -> PreparedDownload:
    """
    Menggabungkan stream video HD + audio menjadi MP4 faststart (kompatibel lintas perangkat),
    lalu mengalirkannya dan otomatis menghapus direktori sementara segera setelah respons selesai.
    """
    temp_dir = tempfile.TemporaryDirectory(prefix=TEMP_DIR_PREFIX)
    output_template = str(Path(temp_dir.name) / "media.%(ext)s")
    cleanup_done = False

    def _cleanup() -> None:
        nonlocal cleanup_done
        if cleanup_done:
            return
        cleanup_done = True
        cleanup_partial_files(Path(temp_dir.name))
        temp_dir.cleanup()

    cmd = [
        *ytdlp_cmd,
        "--no-playlist",
        "--no-warnings",
        "--no-exec",
        "--no-part",
        "--no-progress",
        "--socket-timeout",
        "20",
        "--ffmpeg-location",
        ffmpeg_bin,
        "--merge-output-format",
        "mp4",
        "--postprocessor-args",
        f"Merger:{' '.join(_ffmpeg_thread_args())} -movflags +faststart",
        "-f",
        selector,
        "-o",
        output_template,
        *_cookies_args(),
        "--",
        validated.url,
    ]

    proc: Optional[asyncio.subprocess.Process] = None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await asyncio.wait_for(
            proc.communicate(), timeout=DEFAULT_DOWNLOAD_TIMEOUT
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        _cleanup()
        raise MediaServiceError(
            "Waktu penggabungan video dan audio habis.",
            status_code=504,
            code="TIMEOUT",
        ) from exc
    except OSError as exc:
        _cleanup()
        raise MediaServiceError(
            "Gagal menjalankan proses penggabungan media.",
            status_code=500,
            code="EXEC_ERROR",
        ) from exc
    except BaseException:
        _cleanup()
        raise

    if proc.returncode != 0:
        err_text = (stderr or b"").decode("utf-8", errors="ignore")
        _cleanup()
        logger.warning("yt-dlp merge failed (%s): %s", validated.platform, err_text[:500])
        raise _classify_ytdlp_error(err_text, validated.platform_label)

    files = sorted(Path(temp_dir.name).glob("media.*"))
    if not files:
        _cleanup()
        raise MediaServiceError(
            "File hasil penggabungan media tidak ditemukan.",
            status_code=502,
            code="MERGE_FAILED",
        )

    target_file = files[0]
    file_size = target_file.stat().st_size

    async def body_stream() -> AsyncIterator[bytes]:
        fh = None
        try:
            fh = await asyncio.to_thread(target_file.open, "rb")
            while True:
                chunk = await asyncio.to_thread(fh.read, CHUNK_SIZE)
                if not chunk:
                    break
                yield chunk
        finally:
            if fh is not None:
                await asyncio.to_thread(fh.close)
            _cleanup()

    return PreparedDownload(
        stream=body_stream(),
        filename=filename,
        content_type="video/mp4",
        content_disposition=build_content_disposition(filename),
        content_length=file_size,
    )
