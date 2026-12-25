"""Validasi URL, deteksi platform, dan sanitasi parameter untuk UnduhMedia API."""

from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass
from typing import Optional
from urllib.parse import quote, urlsplit

MAX_URL_LENGTH = 2048

# Allowlist domain platform media sosial yang didukung
PLATFORM_DOMAINS: dict[str, tuple[str, ...]] = {
    "youtube": (
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com",
    ),
    "instagram": (
        "instagram.com",
        "www.instagram.com",
        "m.instagram.com",
    ),
    "facebook": (
        "facebook.com",
        "www.facebook.com",
        "m.facebook.com",
        "web.facebook.com",
        "fb.watch",
        "fb.com",
        "www.fb.com",
    ),
    "tiktok": (
        "tiktok.com",
        "www.tiktok.com",
        "m.tiktok.com",
        "vt.tiktok.com",
        "vm.tiktok.com",
    ),
    "x": (
        "x.com",
        "www.x.com",
        "mobile.x.com",
        "twitter.com",
        "www.twitter.com",
        "mobile.twitter.com",
    ),
}

PLATFORM_LABELS: dict[str, str] = {
    "youtube": "YouTube",
    "instagram": "Instagram",
    "facebook": "Facebook",
    "tiktok": "TikTok",
    "x": "X (Twitter)",
}

# Peta terbalik domain -> platform
_DOMAIN_TO_PLATFORM: dict[str, str] = {
    domain: platform
    for platform, domains in PLATFORM_DOMAINS.items()
    for domain in domains
}

# Regex ketat untuk format_id (mencegah injeksi flag CLI atau karakter aneh)
FORMAT_ID_PATTERN = re.compile(r"^[A-Za-z0-9_+.-]{1,64}$")
AUDIO_MP3_PATTERN = re.compile(r"^mp3-(64|96|128|160|192|256|320)$")
VIDEO_HEIGHT_PATTERN = re.compile(r"^video-(\d{3,4})$")
CONTROL_CHARS_PATTERN = re.compile(r"[\x00-\x1f\x7f\s]")
INVALID_FILENAME_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]+')


class ValidationError(ValueError):
    """Error validasi input yang aman ditampilkan ke pengguna."""


@dataclass(frozen=True)
class ValidatedUrl:
    url: str
    hostname: str
    platform: str
    platform_label: str


def _is_ip_literal(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def detect_platform_from_host(hostname: str) -> Optional[str]:
    host = hostname.lower().rstrip(".")
    return _DOMAIN_TO_PLATFORM.get(host)


def validate_media_url(raw_url: str) -> ValidatedUrl:
    """Memvalidasi URL media sosial secara ketat untuk mencegah SSRF & command injection."""
    if not isinstance(raw_url, str):
        raise ValidationError("Tautan harus berupa teks.")

    url = raw_url.strip()
    if not url:
        raise ValidationError("Mohon masukkan tautan video terlebih dahulu.")

    if len(url) > MAX_URL_LENGTH:
        raise ValidationError("Tautan terlalu panjang (maksimal 2.048 karakter).")

    if CONTROL_CHARS_PATTERN.search(url):
        raise ValidationError(
            "Tautan mengandung spasi atau karakter tidak valid. Pastikan hanya menempelkan satu URL."
        )

    if url.startswith("-"):
        raise ValidationError("Format tautan tidak valid.")

    try:
        parts = urlsplit(url)
    except ValueError as exc:
        raise ValidationError("Format tautan tidak dapat dibaca.") from exc

    scheme = (parts.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise ValidationError("Tautan harus diawali dengan https:// atau http://.")

    if parts.username or parts.password:
        raise ValidationError("Tautan tidak boleh mengandung kredensial login.")

    if parts.port not in (None, 80, 443):
        raise ValidationError("Port pada tautan tidak diizinkan.")

    hostname = (parts.hostname or "").lower().rstrip(".")
    if not hostname:
        raise ValidationError("Domain pada tautan tidak valid.")

    if _is_ip_literal(hostname) or hostname == "localhost":
        raise ValidationError("Tautan ke alamat lokal atau IP tidak diizinkan.")

    platform = detect_platform_from_host(hostname)
    if not platform:
        raise ValidationError(
            "Platform belum didukung. Gunakan tautan dari YouTube, Instagram, Facebook, TikTok, atau X (Twitter)."
        )

    # Normalisasi fragment agar yt-dlp hanya memproses URL inti
    cleaned = f"{scheme}://{parts.netloc}{parts.path or '/'}"
    if parts.query:
        cleaned = f"{cleaned}?{parts.query}"

    return ValidatedUrl(
        url=cleaned,
        hostname=hostname,
        platform=platform,
        platform_label=PLATFORM_LABELS[platform],
    )


def validate_format_id(format_id: str) -> str:
    """Memvalidasi parameter format_id agar aman diteruskan ke yt-dlp/ffmpeg."""
    if not isinstance(format_id, str):
        raise ValidationError("Format unduhan tidak valid.")

    cleaned = format_id.strip()
    if not cleaned:
        return "best"

    if cleaned.startswith("-") or not FORMAT_ID_PATTERN.match(cleaned):
        raise ValidationError("ID format unduhan tidak valid.")

    # Cegah operator pemilihan format aneh jika bukan preset kami
    if "+" in cleaned:
        parts = cleaned.split("+")
        if len(parts) != 2 or not all(part.isalnum() or "_" in part or "-" in part for part in parts):
            raise ValidationError("Kombinasi format unduhan tidak diizinkan.")

    return cleaned


def parse_audio_bitrate(format_id: str) -> Optional[int]:
    match = AUDIO_MP3_PATTERN.match(format_id)
    if match:
        return int(match.group(1))
    return None


def parse_video_height(format_id: str) -> Optional[int]:
    match = VIDEO_HEIGHT_PATTERN.match(format_id)
    if match:
        height = int(match.group(1))
        if 144 <= height <= 4320:
            return height
    return None


def sanitize_filename(title: str, extension: str) -> str:
    """Membuat nama file aman lintas OS dan header HTTP."""
    ext = re.sub(r"[^a-zA-Z0-9]", "", extension or "mp4").lower() or "mp4"
    base = (title or "unduhmedia-video").strip()
    base = INVALID_FILENAME_CHARS.sub(" ", base)
    base = re.sub(r"\s+", " ", base).strip(" ._-")

    if not base:
        base = "unduhmedia-video"

    # Batasi panjang nama file agar aman di sistem file dan header
    if len(base) > 96:
        base = base[:96].rstrip(" ._-")

    return f"{base}.{ext}"


def build_content_disposition(filename: str) -> str:
    """Membangun header Content-Disposition aman dengan fallback ASCII + UTF-8 (RFC 5987)."""
    ascii_fallback = filename.encode("ascii", "ignore").decode("ascii").strip()
    ascii_fallback = ascii_fallback.replace('"', "").replace("'", "")
    if not ascii_fallback or ascii_fallback.startswith("."):
        ext = filename.rsplit(".", 1)[-1] if "." in filename else "mp4"
        ascii_fallback = f"unduhmedia-video.{ext}"
    encoded = quote(filename, safe="")
    return f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{encoded}"
