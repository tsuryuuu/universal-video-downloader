# Plan — UnduhMedia: PWA Mobile-Ready & Siap Deploy (3 Fase)

## Konteks & Hasil Audit

Proyek: FastAPI backend (`backend/main.py`, `validators.py`, `media_service.py`, tests lengkap) + React/Vite/Tailwind 4 frontend. Semua kode sudah dibaca. Kontrak arsitektur ada di `AGENTS.md`.

### Temuan audit (bug / belum lengkap)

**Backend**
1. `backend/main.py:96-106` — root `/` masih JSON API-info; **belum** menyajikan `frontend/dist`. Wajib ditambah sesuai `AGENTS.md` poin 2.
2. `backend/main.py:33-36` — CORS hanya list tetap dari `CORS_ORIGINS`. Akses dari HP via Wi-Fi lokal (`http://192.168.x.x:5173`) akan ditolak. Perlu `allow_origin_regex` + env `CORS_ORIGIN_REGEX`.
3. `backend/tests/test_api.py:142-150` — `test_root_and_health` mengunci root sebagai JSON; harus disesuaikan saat static mount ditambah (strategi: mount `StaticFiles(html=True)` hanya jika `frontend/dist` ada, fallback JSON bila tidak — test lama tetap valid, ditambah test baru).
4. `HOST`/`PORT` di `backend/.env.example` tidak pernah dibaca kode — perlu runner uvicorn bawaan (`if __name__ == "__main__"`) untuk kebutuhan Docker/HF Spaces (port 7860).
5. Kode inti (`validators.py`, `media_service.py`) sehat: tanpa `shell=True`, anti-SSRF, allowlist domain, cleanup temp dir di `finally`. Tidak ada bug blocking.

**Frontend**
6. Tidak ada `frontend/public/`, manifest, ikon PWA, atau `vite-plugin-pwa` (package.json hanya react/lucide/tailwind/vite 6).
7. `src/services/api.js:1-5` — sudah relative `/api` by default (bagus); pastikan tidak ada hardcode localhost di file lain (tidak ada; proxy dev di `vite.config.js` boleh tetap).
8. `src/services/api.js:107-158` — `triggerStreamDownload` fetch + `response.blob()`: mem-buffer seluruh video di RAM, berisiko di HP untuk file besar. Beri fallback anchor/direct navigation.
9. `index.html` — belum ada `theme-color`, `apple-touch-icon`, meta PWA. Logo SVG unduhan sudah ada di favicon (bisa jadi basis ikon).
10. Mobile UX dasar sudah ada (tombol Tempel 1-klik di `UrlInputCard.jsx`, kartu preview responsif di `PreviewCard.jsx`); perlu polesan: target sentuh ≥ 44px, `safe-area-inset`, tombol unduh full-width di mobile.

**Infra**
11. Belum ada `Dockerfile`, `.dockerignore`, `TODO.md`. README belum membahas PWA/deployment dan masih menyarankan `VITE_API_BASE_URL` terpisah.

## Keputusan Desain

- **1 port, 1 server**: backend FastAPI menyajikan `frontend/dist` di root `/` + `/api/*`. CORS tetap ada untuk dev mode (Vite 5173) dan skenario split-host, dengan regex untuk IP LAN.
- **Static mount kondisional**: `app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")` hanya bila `frontend/dist` ada; jika tidak, root tetap JSON (dev/test tetap jalan tanpa build frontend). Mount dilakukan **paling akhir** agar `/api/*` dan `/docs` prioritas.
- **PWA**: `vite-plugin-pwa` versi kompatibel Vite 6 (≥0.21), `registerType: 'autoUpdate'`, manifest didefinisikan di `vite.config.js`, ikon PNG 192/512 + maskable + apple-touch-icon dihasilkan dari SVG logo (script sekali-pakai, mis. ImageMagick/sharp — pilih yang tersedia).
- **API path**: relative `/api` selalu; `VITE_API_BASE_URL` tetap didukung sebagai opsi split-host, tidak wajib.
- **Docker**: multi-stage (Node build → Python slim + ffmpeg + yt-dlp), `ENV PORT=7860` default (HF Spaces) yang bisa dioverride (Render), CMD `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- **Bahasa**: semua pesan UI/dokumen tetap bahasa Indonesia, konsisten dengan kode现有.

## Rencana Implementasi Berurutan

### Langkah 0 — Buat `TODO.md`
Buat `TODO.md` di root berisi checklist 3 fase di bawah (sesuai permintaan user; dibuat dulu karena Plan Mode melarang menulis file non-plan).

### Fase 1 — Backend Unified & Mobile-Ready
1. `backend/main.py`:
   - `_parse_cors_origins()` → tambah parsing `CORS_ORIGIN_REGEX` dan set `allow_origin_regex` pada CORSMiddleware (regex default menampung `localhost`, `127.0.0.1`, `192.168.*`, `10.*`, `172.16-31.*` dengan port bebas, http/https).
   - Tambah logika mount static: cari `frontend/dist` relatif terhadap file `main.py` (`Path(__file__).resolve().parent.parent / "frontend" / "dist"`), mount `StaticFiles(html=True)` di `/` bila ada; root JSON tetap sebagai fallback handler sebelum mount.
   - Tambah `if __name__ == "__main__": uvicorn.run(app, host=os.getenv("HOST","0.0.0.0"), port=int(os.getenv("PORT","8000")))`.
2. `backend/.env.example`: tambah `CORS_ORIGIN_REGEX` contoh + komentar.
3. `backend/tests/test_api.py`: tambah test — root menyajikan index.html bila dist ada (fixture tmp dist atau skip), CORS preflight dari origin `http://192.168.1.50:5173` diterima via regex.
4. Verifikasi: `cd backend && pytest -v` lolos semua. Commit.

### Fase 2 — Frontend PWA & Mobile UX
1. `npm i -D vite-plugin-pwa` (versi kompatibel Vite 6).
2. `vite.config.js`: tambah plugin PWA + objek manifest (name, short_name, description, theme_color `#2563eb`, background_color, display standalone, start_url `/`, icons 192/512 maskable).
3. `frontend/public/`: buat `icons/pwa-192.png`, `icons/pwa-512.png`, `icons/pwa-maskable-512.png`, `apple-touch-icon.png` (180x180) — generate dari SVG logo unduhan; simpan juga `favicon.svg`.
4. `index.html`: `theme-color`, `apple-touch-icon`, meta `mobile-web-app-capable`.
5. `src/services/api.js`: refactor `triggerStreamDownload` — coba anchor langsung (`<a download href=endpoint>`) untuk menghindari buffer penuh; fallback ke blob bila perlu nama file dari header.
6. Polesan mobile UX: `UrlInputCard.jsx` & `PreviewCard.jsx` — target sentuh ≥44px, `pb-[env(safe-area-inset-bottom)]`, tombol unduh full-width di layar < sm (sebagian sudah ada, verifikasi & rapikan).
7. Verifikasi: `cd frontend && npm run build` lolos; cek `dist/` berisi `manifest.webmanifest`, `sw.js`, ikon. Commit.

### Fase 3 — Deployment Config & Docs
1. `Dockerfile` multi-stage di root:
   - Stage `build`: `node:20-slim` → copy `frontend/`, `npm ci`, `npm run build`.
   - Stage final: `python:3.12-slim` → `apt-get install ffmpeg`, `pip install -r backend/requirements.txt` (+ yt-dlp terbaru), copy `backend/` + `--from=build /app/frontend/dist`.
   - `ENV PORT=7860 HOST=0.0.0.0`, `EXPOSE 7860`, `CMD ["python","main.py"]` (memakai runner dari Fase 1).
2. `.dockerignore`: `node_modules`, `.venv`, `dist`, `.git`, `__pycache__`.
3. `README.md`: bagian baru — "Jalankan dalam 1 server (backend menyajikan frontend)", "Akses dari HP via Wi-Fi lokal", "Install sebagai PWA di HP", "Deploy ke Hugging Face Spaces / Render", perbaiki bagian `VITE_API_BASE_URL`.
4. Verifikasi: `pytest -v`, `npm run build`, `docker build` bila tersedia. Commit.

## Validasi Akhir
- `cd backend && pytest -v` → semua hijau.
- `cd frontend && npm run build` → sukses, artefak PWA lengkap di `dist/`.
- Manual: `uvicorn main:app` → buka dari HP via `http://<IP-laptop>:8000`, prompt install PWA muncul, unduh MP4/MP3 berfungsi.

## Risiko & Catatan
- Mount static `/` bisa menimpa route lain jika salah urutan — pastikan mount dilakukan setelah semua route `/api/*` didefinisikan.
- iOS Safari: `download` attribute terbatas; fallback anchor/blob harus diuji; PWA di iOS di-install via "Add to Home Screen".
- HF Spaces tidak punya akses tulis persisten — jangan menyimpan file permanen (sudah aman: temp dir dibersihkan otomatis).
- `yt-dlp` di image Docker perlu di-pip-install agar bisa `pip install -U yt-dlp` saat extractor usang.
- Service worker bisa meng-cache `/api/download` — pastikan workbox hanya precache aset build, default `navigateFallback` ke `index.html`, dan runtime caching untuk API di-nonaktifkan/NetworkOnly agar unduhan streaming tidak terganggu.

## Out of Scope
- Autentikasi/pengguna, antrean unduhan, database riwayat server-side (riwayat tetap localStorage).
- Perubahan selector format/quality engine `media_service.py` (sudah sehat).
