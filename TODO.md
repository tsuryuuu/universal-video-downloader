# TODO — UnduhMedia: PWA Mobile-Ready & Siap Deploy

## Fase 1 — Backend Unified & Mobile-Ready
- [x] `backend/main.py`: parsing `CORS_ORIGIN_REGEX` → `allow_origin_regex` pada CORSMiddleware
- [x] `backend/main.py`: mount `StaticFiles(html=True)` di `/` bila `frontend/dist` ada (fallback JSON root)
- [x] `backend/main.py`: runner uvicorn `if __name__ == "__main__"` (HOST/PORT env)
- [x] `backend/.env.example`: contoh `CORS_ORIGIN_REGEX`
- [x] `backend/tests/test_api.py`: test CORS regex origin LAN + test static serving (skip bila dist tidak ada)
- [x] Verifikasi `pytest -v` → commit

## Fase 2 — Frontend PWA & Mobile UX
- [x] Install `vite-plugin-pwa` (kompatibel Vite 6)
- [x] `vite.config.js`: plugin PWA + manifest (theme #2563eb, standalone, ikon 192/512 maskable)
- [x] `frontend/public/icons/`: pwa-192.png, pwa-512.png, pwa-maskable-512.png, apple-touch-icon.png (180)
- [x] `index.html`: theme-color, apple-touch-icon, meta mobile-web-app-capable
- [x] `src/services/api.js`: `triggerStreamDownload` → anchor langsung dulu, fallback blob
- [x] Polesan mobile UX: target sentuh ≥44px, safe-area-inset, tombol unduh full-width mobile
- [x] Verifikasi `npm run build` (dist berisi manifest.webmanifest, sw.js, ikon) → commit

## Fase 3 — Deployment Config & Docs
- [x] `Dockerfile` multi-stage (node:20-slim build → python:3.12-slim + ffmpeg + yt-dlp, PORT=7860)
- [x] `.dockerignore`
- [x] `README.md`: 1-server mode, akses HP via Wi-Fi, install PWA, deploy HF Spaces/Render, perbaiki `VITE_API_BASE_URL`
- [x] Verifikasi `pytest -v` + `npm run build` (+ `docker build` bila tersedia) → commit
