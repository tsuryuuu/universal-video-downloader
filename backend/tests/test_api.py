"""Pengujian otomatis validasi keamanan, error handling, CORS, dan format builder UnduhMedia."""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402
from media_service import (  # noqa: E402
    MediaServiceError,
    PreparedDownload,
    _build_format_options,
    _classify_ytdlp_error,
    _ffmpeg_thread_args,
    cleanup_partial_files,
    cleanup_stale_temp_files,
)
from validators import (  # noqa: E402
    ValidationError,
    build_content_disposition,
    sanitize_filename,
    validate_format_id,
    validate_media_url,
)

client = TestClient(app)


class TestUrlValidation:
    @pytest.mark.parametrize(
        ("url", "expected_platform"),
        [
            ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"),
            ("https://youtu.be/dQw4w9WgXcQ", "youtube"),
            ("https://www.youtube.com/shorts/abc123XYZ", "youtube"),
            ("https://www.instagram.com/reel/Cxyz123/", "instagram"),
            ("https://www.facebook.com/watch/?v=1234567890", "facebook"),
            ("https://fb.watch/abcDEF12/", "facebook"),
            ("https://www.tiktok.com/@user/video/7123456789012345678", "tiktok"),
            ("https://vt.tiktok.com/ZSNabc123/", "tiktok"),
            ("https://x.com/openai/status/1234567890123456789", "x"),
            ("https://twitter.com/openai/status/1234567890123456789", "x"),
        ],
    )
    def test_valid_platform_urls(self, url: str, expected_platform: str) -> None:
        result = validate_media_url(url)
        assert result.platform == expected_platform
        assert result.url.startswith("https://")

    @pytest.mark.parametrize(
        "bad_url",
        [
            "",
            "   ",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "http://localhost:8000/api/health",
            "http://127.0.0.1/secret",
            "https://169.254.169.254/latest/meta-data/",
            "https://evil-youtube.com/watch?v=123",
            "https://youtube.com.evil.example/watch?v=123",
            "https://user:pass@www.youtube.com/watch?v=123",
            "https://www.youtube.com:8080/watch?v=123",
            "https://www.youtube.com/watch?v=123;rm -rf /",
            "--exec 'id'",
            "https://www.tiktok.com/@a/video/1\n--exec id",
            "https://example.org/video.mp4",
        ],
    )
    def test_rejects_malicious_or_unsupported_urls(self, bad_url: str) -> None:
        with pytest.raises(ValidationError):
            validate_media_url(bad_url)


class TestFormatAndFilenameSanitization:
    def test_valid_format_ids(self) -> None:
        assert validate_format_id("video-1080") == "video-1080"
        assert validate_format_id("mp3-320") == "mp3-320"
        assert validate_format_id("best") == "best"
        assert validate_format_id("137+140") == "137+140"
        assert validate_format_id("") == "best"

    @pytest.mark.parametrize("bad_fmt", ["--exec", "-f", "best;whoami", "a/b", "video$(id)"])
    def test_rejects_unsafe_format_ids(self, bad_fmt: str) -> None:
        with pytest.raises(ValidationError):
            validate_format_id(bad_fmt)

    def test_sanitize_filename_and_header(self) -> None:
        fname = sanitize_filename('Judul: Video / Keren? *Test* "2026"', "mp4")
        assert "/" not in fname
        assert ":" not in fname
        assert fname.endswith(".mp4")
        disposition = build_content_disposition("Video Keren 😎.mp4")
        assert disposition.startswith("attachment;")
        assert "filename*=UTF-8''" in disposition


class TestFormatBuilderAndErrorClassifier:
    def test_builds_deduplicated_video_and_mp3_options(self) -> None:
        sample_formats = [
            {"format_id": "18", "ext": "mp4", "vcodec": "avc1", "acodec": "mp4a", "width": 640, "height": 360, "tbr": 500},
            {"format_id": "136", "ext": "mp4", "vcodec": "avc1", "acodec": "none", "width": 1280, "height": 720, "tbr": 1500},
            {"format_id": "137", "ext": "mp4", "vcodec": "avc1", "acodec": "none", "width": 1920, "height": 1080, "tbr": 3200},
            {"format_id": "140", "ext": "m4a", "vcodec": "none", "acodec": "mp4a", "abr": 128, "tbr": 128},
        ]
        options = _build_format_options(sample_formats, duration=120, ffmpeg_available=True)
        video_opts = [o for o in options if o["type"] == "video"]
        audio_opts = [o for o in options if o["type"] == "audio"]
        assert [o["height"] for o in video_opts] == [1080, 720, 360]
        assert len(audio_opts) == 3
        assert all(o["ext"] == "mp3" for o in audio_opts)

    def test_handles_vertical_video_tier(self) -> None:
        portrait_formats = [
            {"format_id": "hd", "ext": "mp4", "vcodec": "h264", "acodec": "aac", "width": 1080, "height": 1920, "tbr": 2500},
        ]
        options = _build_format_options(portrait_formats, duration=30, ffmpeg_available=True)
        video_opts = [o for o in options if o["type"] == "video"]
        assert video_opts[0]["height"] == 1080
        assert video_opts[0]["format_id"] == "video-1920"
        assert video_opts[0]["resolution"] == "1080×1920"

    def test_classifies_common_errors_in_indonesian(self) -> None:
        err_private = _classify_ytdlp_error("ERROR: This video is private", "YouTube")
        assert err_private.status_code == 403
        assert err_private.code == "PRIVATE_OR_AUTH_REQUIRED"

        err_outdated = _classify_ytdlp_error("ERROR: Unable to extract video data", "TikTok")
        assert err_outdated.status_code == 502
        assert err_outdated.code == "YTDLP_OUTDATED"

        err_missing = _classify_ytdlp_error("ERROR: Video unavailable", "Instagram")
        assert err_missing.status_code == 404
        assert err_missing.code == "MEDIA_NOT_FOUND"


class TestResourceLimitsAndCleanup:
    def test_ffmpeg_thread_args_limited(self) -> None:
        args = _ffmpeg_thread_args()
        assert args[0] == "-threads"
        assert int(args[1]) >= 1

    def test_cleanup_partial_files_removes_leftovers(self, tmp_path: Path) -> None:
        for name in ("video.mp4.part", "video.ytdl", "video.temp.mp4", "video.mp4"):
            (tmp_path / name).write_bytes(b"x")
        removed = cleanup_partial_files(tmp_path)
        assert removed == 3
        assert (tmp_path / "video.mp4").exists()
        assert not (tmp_path / "video.mp4.part").exists()
        assert not (tmp_path / "video.ytdl").exists()
        assert not (tmp_path / "video.temp.mp4").exists()

    def test_cleanup_stale_temp_dirs(self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        stale = tmp_path / "unduhmedia_stale"
        stale.mkdir()
        (stale / "media.mp4.part").write_bytes(b"x")
        fresh = tmp_path / "unduhmedia_fresh"
        fresh.mkdir()
        old_time = 1_000_000
        import os as _os

        _os.utime(stale, (old_time, old_time))
        _os.utime(stale / "media.mp4.part", (old_time, old_time))
        monkeypatch.setattr("media_service.tempfile.gettempdir", lambda: str(tmp_path))
        removed = cleanup_stale_temp_files(max_age_seconds=60)
        assert removed == 1
        assert not stale.exists()
        assert fresh.exists()


class TestApiEndpoints:
    def test_root_and_health(self) -> None:
        r_root = client.get("/")
        assert r_root.status_code == 200
        if (BACKEND_DIR.parent / "frontend" / "dist" / "index.html").is_file():
            # Frontend build tersedia: root menyajikan index.html via StaticFiles.
            assert "text/html" in r_root.headers["content-type"]
        else:
            assert r_root.json()["service"] == "UnduhMedia API"

        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        assert "yt_dlp" in r_health.json()
        assert "ffmpeg" in r_health.json()

    def test_info_rejects_invalid_url_with_400(self) -> None:
        res = client.post("/api/info", json={"url": "https://evil.example/video"})
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "INVALID_INPUT"

    def test_info_returns_metadata_when_mocked(self) -> None:
        fake_info = {
            "id": "abc123",
            "title": "Contoh Video",
            "platform": "youtube",
            "platform_label": "YouTube",
            "uploader": "Kreator Uji",
            "duration": 95,
            "thumbnail": "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
            "formats": [],
        }
        with patch("main.extract_media_info", new=AsyncMock(return_value=fake_info)):
            res = client.post("/api/info", json={"url": "https://www.youtube.com/watch?v=abc123"})
        assert res.status_code == 200
        assert res.json()["title"] == "Contoh Video"

    def test_info_propagates_media_service_error(self) -> None:
        with patch(
            "main.extract_media_info",
            new=AsyncMock(
                side_effect=MediaServiceError(
                    "Konten privat.", status_code=403, code="PRIVATE_OR_AUTH_REQUIRED"
                )
            ),
        ):
            res = client.post("/api/info", json={"url": "https://www.instagram.com/reel/private123/"})
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "PRIVATE_OR_AUTH_REQUIRED"

    def test_download_rejects_bad_format_id(self) -> None:
        res = client.get(
            "/api/download",
            params={
                "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "format_id": "--exec=id",
            },
        )
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "INVALID_INPUT"

    def test_download_supports_head_method(self) -> None:
        async def fake_stream():
            yield b"fake-video-bytes"

        fake_prepared = PreparedDownload(
            stream=fake_stream(),
            filename="Contoh Video.mp4",
            content_type="video/mp4",
            content_disposition=build_content_disposition("Contoh Video.mp4"),
            content_length=16,
        )
        params = {
            "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "format_id": "video-1920",
        }
        with patch("main.prepare_download_stream", new=AsyncMock(return_value=fake_prepared)):
            res = client.head("/api/download", params=params)
        assert res.status_code == 200
        assert "attachment" in res.headers["content-disposition"]
        assert res.headers["x-media-filename"]
        assert res.headers["content-type"].startswith("video/mp4")
        assert res.headers["content-length"] == "16"

    def test_download_head_rejects_bad_format_id(self) -> None:
        res = client.head(
            "/api/download",
            params={
                "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "format_id": "--exec=id",
            },
        )
        assert res.status_code == 400

    def test_cors_header_present_for_allowed_origin(self) -> None:
        res = client.options(
            "/api/info",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert res.status_code == 200
        assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"

    @pytest.mark.parametrize(
        "origin",
        [
            "http://localhost",
            "https://localhost",
            "capacitor://localhost",
        ],
    )
    def test_cors_preflight_allows_capacitor_android_origins(self, origin: str) -> None:
        res = client.options(
            "/api/info",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
            },
        )
        assert res.status_code == 200
        assert res.headers.get("access-control-allow-origin") == origin

    @pytest.mark.parametrize(
        "origin",
        [
            "http://192.168.1.50:5173",
            "http://10.0.0.7:3000",
            "http://172.16.5.9:8000",
            "https://localhost:4173",
        ],
    )
    def test_cors_preflight_allows_lan_origins_via_regex(self, origin: str) -> None:
        res = client.options(
            "/api/info",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
            },
        )
        assert res.status_code == 200
        assert res.headers.get("access-control-allow-origin") == origin

    def test_cors_preflight_rejects_unknown_origin(self) -> None:
        res = client.options(
            "/api/info",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert res.headers.get("access-control-allow-origin") is None

    def test_unknown_api_path_returns_json_404_not_html(self) -> None:
        res = client.get("/api/does-not-exist")
        assert res.status_code == 404
        assert "application/json" in res.headers["content-type"]
        body = res.json()
        assert body["error"]["code"] == "NOT_FOUND"

    def test_api_method_mismatch_returns_json_405_not_html(self) -> None:
        res = client.post("/api/download", params={"url": "https://www.youtube.com/watch?v=abc123"})
        assert res.status_code == 405
        assert "application/json" in res.headers["content-type"]
        assert res.json()["error"]["code"] == "METHOD_NOT_ALLOWED"
        assert res.headers["allow"] == "GET, HEAD"

    def test_unknown_api_subpath_returns_json_404_not_405(self) -> None:
        res = client.get("/api/info/extra")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "NOT_FOUND"

    @pytest.mark.skipif(
        not (BACKEND_DIR.parent / "frontend" / "dist" / "index.html").is_file(),
        reason="frontend/dist belum di-build; root fallback JSON dipakai",
    )
    def test_root_serves_frontend_index_when_dist_exists(self) -> None:
        res = client.get("/")
        assert res.status_code == 200
        assert "text/html" in res.headers["content-type"]
        assert "<div id=\"root\">" in res.text

        res_api = client.get("/api/health")
        assert res_api.status_code == 200
        assert "yt_dlp" in res_api.json()
