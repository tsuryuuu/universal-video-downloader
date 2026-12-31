# KONTRAK ARSITEKTUR UNDUHMEDIA (FASTAPI + REACT PWA)
1. **Struktur Proyek:** Kode Python berada di `backend/` (`main.py`, `validators.py`, `media_service.py`) dan kode React berada di `frontend/`.
2. **Dukungan Akses HP & PWA:**
   - Frontend wajib mendukung PWA (`vite-plugin-pwa`) dengan `manifest.webmanifest`, ikon aplikasi, serta UI responsif *mobile-first* yang nyaman dipakai di layar HP.
   - Backend FastAPI (`backend/main.py`) wajib mampu menyajikan hasil build statis `frontend/dist` secara langsung di root `/` (selain endpoint `/api/*`) dan mengizinkan koneksi jaringan lokal (`0.0.0.0`) agar aplikasi bisa diakses dari HP lewat Wi-Fi lokal maupun saat di-deploy online dalam satu server.
3. **Keamanan & Media Engine:**
   - Dilarang keras menggunakan `shell=True` saat memanggil `yt-dlp` atau `ffmpeg`.
   - Pertahankan validasi allowlist domain, anti-SSRF, dan pembersihan file sementara otomatis setelah streaming selesai.
4. **Alur Kerja Bertahap:** Baca seluruh kode yang ada terlebih dahulu sebelum mengubah apa pun. Kerjakan 1 fase dari `TODO.md` per sesi, verifikasi bebas error (`pytest` dan `npm run build`), lalu commit ke Git.
