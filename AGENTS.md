# KONTRAK ARSITEKTUR UNDUHMEDIA (FASTAPI + REACT PWA + ANDROID CAPACITOR)

1. **Struktur Proyek:** Kode Python berada di `backend/` (`main.py`, `validators.py`, `media_service.py`) dan kode React berada di `frontend/`. Fitur native Android berada di plugin Capacitor `frontend/android/app/src/main/java/com/tsuryuuu/unduhmedia/`.
2. **Dukungan Akses HP & PWA:**
   - Frontend wajib mendukung PWA (`vite-plugin-pwa`) dengan `manifest.webmanifest`, ikon aplikasi, serta UI responsif *mobile-first* yang nyaman dipakai di layar HP.
   - Backend FastAPI (`backend/main.py`) wajib mampu menyajikan hasil build statis `frontend/dist` secara langsung di root `/` (selain endpoint `/api/*`) dan mengizinkan koneksi jaringan lokal (`0.0.0.0`) agar aplikasi bisa diakses dari HP lewat Wi-Fi lokal maupun saat di-deploy online dalam satu server.
3. **Keamanan & Media Engine:**
   - Dilarang keras menggunakan `shell=True` saat memanggil `yt-dlp` atau `ffmpeg`.
   - Pertahankan validasi allowlist domain, anti-SSRF, dan pembersihan file sementara otomatis setelah streaming selesai.
4. **Alur Kerja Bertahap (V3 — 3 Fase Berurutan):**
   - Baca `TODO.md`, `README.md`, dan seluruh kode terkait sebelum mengubah apa pun.
   - Kerjakan **1 fase per sesi** dari `TODO.md` secara berurutan: Fase 1 → Fase 2 → Fase 3. Jangan melompati checkpoint atau mencampur perubahan lintas fase.
   - Patuhi **kepemilikan file per fase** di `TODO.md`. Jangan mengubah file di luar daftar fase aktif; file yang dipakai lintas fase hanya boleh diubah pada method/bagian yang disebutkan. Jika terpaksa menyentuh file lain, perbarui `TODO.md` lebih dulu dan catat alasannya.
   - Verifikasi wajib setiap task/fase dari `frontend/`:
     ```bash
     npm run lint && npm run build && npx cap sync android
     ```
     Script `lint` dibuat di Task 1.1 (Fase 1). Kompilasi Java/Gradle **tidak dapat diverifikasi lokal** karena JDK/Android SDK tidak tersedia; verifikasi build native melalui CI `.github/workflows/build-apk.yml` (push `main` / `workflow_dispatch`) dan jangan menandai task selesai sebelum CI hijau serta artifact release terverifikasi.
   - Setelah 1 fase lolos verifikasi, perbarui checkbox `TODO.md`, commit perubahan fase tersebut, lalu dorong ke `main`.
5. **Aturan V3 Android (Wajib):**
   - **Signing permanen:** keystore hanya dari `frontend/android/keystore.properties` lokal atau environment variable CI. Di CI, decode `ANDROID_KEYSTORE_BASE64` hanya ke `$RUNNER_TEMP`. Secrets yang dipakai: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Dilarang meng-commit `*.jks`, `*.keystore`, `keystore.properties`, atau secret apa pun. Build release tanpa kredensial harus gagal dengan pesan jelas.
   - **Versioning otomatis:** `versionName = 4.0.<github.run_number>`, `versionCode = 4000000 + <github.run_number>`; fallback lokal `4.0.0` / `4000000` (skema V4 di `TODO.md`). Jangan hardcode versi atau mengunggah APK debug sebagai rilis. Jangan mengganti nama/menghapus workflow agar nomor run tidak reset.
   - **Batas native vs web:** fitur Android V3 (notifikasi, progress/ETA, subtitle, File Terunduh, Share Intent) diimplementasikan lewat plugin `LocalMediaDownloader` dan wrapper `frontend/src/services/api.js`; pertahankan fallback web/PWA yang ada. Backend tidak diubah pada V3.
   - **Notifikasi:** gunakan channel Android + izin runtime `POST_NOTIFICATIONS` (API 33+). Bila izin ditolak, unduhan wajib tetap berjalan tanpa crash. Foreground service tidak termasuk V3.
   - **Subtitle:** gunakan mode terpisah dengan argumen `--write-subs --write-auto-subs --sub-format srt --skip-download`; operasi subtitle tidak boleh menghasilkan file media.
   - **File & Share:** akses file hanya di dalam folder `Download/UnduhMedia`, tolak path traversal, dan buka via `FileProvider` (`${applicationId}.fileprovider`) + `Intent.ACTION_VIEW` dengan grant baca. Share Intent hanya memproses teks yang mengandung URL `http(s)` yang tervalidasi.
   - **Jangan longgarkan** allowlist domain, anti-SSRF, pembersihan file sementara, atau larangan `shell=True`.

## Kepemilikan File per Fase (ringkas — detail di `TODO.md`)

- **Fase 1 (Rilis Permanen & Clipboard):** `.github/workflows/build-apk.yml`, `frontend/android/app/build.gradle`, `.gitignore`, `frontend/android/.gitignore`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/eslint.config.js`, `frontend/src/components/UrlInputCard.jsx`, perbaikan lint mekanis `frontend/src/**`, file generated Capacitor (`capacitor.settings.gradle`, `app/capacitor.build.gradle`), `README.md`.
- **Fase 2 (Notifikasi, Progress/ETA & Subtitle):** `LocalMediaDownloaderPlugin.java`, `DownloadNotificationHelper.java` (baru), `MainActivity.java` (izin notifikasi), `AndroidManifest.xml` (`POST_NOTIFICATIONS`), `res/drawable/ic_stat_download.xml`, `frontend/src/services/api.js`, `frontend/src/App.jsx`, `frontend/src/components/PreviewCard.jsx`, `frontend/src/utils/platform.js`, `README.md`.
- **Fase 3 (File Terunduh & Share Intent):** `LocalMediaDownloaderPlugin.java` (method daftar/buka/share), `DownloadedFileStore.java` (baru), `MainActivity.java` (share intent), `AndroidManifest.xml` (`ACTION_SEND`), `res/xml/file_paths.xml`, `frontend/src/services/api.js`, `frontend/src/App.jsx`, `frontend/src/components/DownloadedFilesPanel.jsx` (baru), `README.md`.
