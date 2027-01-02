# UnduhMedia — Universal Social Media Video Downloader

Aplikasi web modern berbasis arsitektur **Client-Server** untuk mengambil metadata dan mengunduh video atau audio (MP4 / MP3) dari berbagai platform media sosial (**YouTube, Instagram Reels/Post, Facebook, TikTok, dan X/Twitter**) menggunakan engine open-source **`yt-dlp`** dan **`ffmpeg`** secara mandiri (tanpa layanan pihak ketiga berbayar).

## Arsitektur Proyek

```text
universal-video-downloader/
├── backend/                        # FastAPI + yt-dlp + ffmpeg (server/streaming mode)
│   ├── main.py                     # Entrypoint: CORS, /api/health, /api/info, /api/download, serve frontend/dist
│   ├── validators.py               # Validasi URL, allowlist domain, anti-SSRF, sanitasi format_id
│   ├── media_service.py            # Eksekusi yt-dlp/ffmpeg aman (tanpa shell=True) + streaming
│   ├── tests/test_api.py           # Pengujian keamanan, validasi, error handling, CORS
│   ├── requirements.txt
│   └── .env.example
├── frontend/                       # React + Vite + Tailwind CSS (PWA + APK)
│   ├── public/icons/               # Ikon PWA (192/512, maskable, apple-touch-icon)
│   ├── src/
│   │   ├── App.jsx
│   │   ├── services/api.js         # Klien API + bridge engine lokal (Capacitor)
│   │   ├── utils/platform.js       # Deteksi platform & formatter
│   │   └── components/             # Header, UrlInputCard, PreviewCard, HistoryList, dll.
│   ├── android/                    # Proyek Capacitor Android
│   │   └── app/src/main/java/com/tsuryuuu/unduhmedia/
│   │       └── LocalMediaDownloaderPlugin.java  # Engine lokal yt-dlp+ffmpeg di APK
│   ├── capacitor.config.json
│   ├── vite.config.js              # Vite + PWA (manifest/service worker) + proxy /api
│   └── package.json
├── .github/workflows/build-apk.yml # Build APK release bertanda tangan otomatis (GitHub Actions)
├── Dockerfile                      # Multi-stage: Node build → Python + ffmpeg + yt-dlp
├── .dockerignore
└── README.md
```

## Fitur Utama

- **Deteksi Platform Otomatis**: Mengenali tautan YouTube, Instagram, Facebook, TikTok, dan X/Twitter secara real-time lengkap dengan ikon dan badge platform.
- **Input Cepat & Responsif**: Kolom input URL besar di tengah dengan tombol **Tempel** (Clipboard native di APK, Clipboard API di web), **Bersihkan**, dan dukungan tekan `Enter`.
- **Preview Card Lengkap**: Menampilkan thumbnail, judul, kreator/channel, durasi, jumlah tayangan, dan pilihan tab **Video (MP4)** maupun **Audio (MP3)**.
- **Resolusi HD (MP4) + MP3**: Pilihan kualitas MP4 hingga resolusi yang tersedia (termasuk 1080p/720p/480p/360p; stream video+audio dipisah digabung otomatis oleh `ffmpeg`) dan audio MP3 (64–320 kbps).
- **Antrian & Kontrol Unduhan**: tombol **Antrikan** di kartu pratinjau menambahkan format pilihan ke antrian yang diproses berurutan. Item menunggu dapat dihapus, unduhan aktif dapat dibatalkan (engine lokal via `destroyProcessById`, mode server via `AbortController`), item gagal/dibatalkan dapat dicoba lagi, dan unduhan yang dibatalkan dilanjutkan dari file parsial (`--continue`).
- **Unduhan Latar Belakang (APK)**: unduhan engine lokal berjalan di foreground service Android bertipe `dataSync` sehingga tetap berjalan saat aplikasi di-background atau layar mati. Notifikasi progres persisten bersifat *ongoing* (`setOnlyAlertOnce(true)` + throttled) dan menyediakan tombol **Batalkan** yang memakai jalur pembatalan yang sama dengan `cancelDownload` (file `.part` dipertahankan untuk resume). Bila foreground service gagal dimulai karena kondisi OS, unduhan tetap lanjut di foreground tanpa crash. Pada Android 15, foreground service `dataSync` dibatasi sekitar 6 jam per 24 jam; jika batas tercapai atau proses dihentikan OS, unduhan dapat dilanjutkan lewat **Coba lagi** dari file parsial.
- **Streaming Langsung (Tanpa Penuh Disk)**: Endpoint `/api/download` mengalirkan media langsung ke browser (`Content-Disposition: attachment`) tanpa menumpuk file untuk streaming tunggal/audio. Untuk gabungan video+audio terpisah (mis. YouTube HD), `ffmpeg` menggabungkan sementara lalu file sementara dihapus otomatis setelah respons selesai (termasuk jika unduhan dibatalkan).
- **Keamanan Berlapis**:
  - Tidak pernah menggunakan `shell=True` saat memanggil `yt-dlp` atau `ffmpeg`.
  - Validasi skema (`http`/`https`), pencegahan kredensial URL, larangan IP privat/localhost (anti-SSRF), dan allowlist domain platform media sosial.
  - Validasi ketat `format_id` serta pemisahan argumen `--` agar URL tidak pernah dianggap sebagai flag CLI.
  - Header CORS terkonfigurasi dan pesan error dalam bahasa Indonesia yang ramah pengguna.
- **APK Android (Engine Lokal)**: Di APK Capacitor, unduhan diproses langsung di perangkat oleh plugin `LocalMediaDownloader` (`yt-dlp` + `ffmpeg`) tanpa bergantung server. File disimpan di folder aplikasi **`UnduhMedia`** (`Android/data/com.tsuryuuu.unduhmedia/files/Download/UnduhMedia`, bebas scoped storage), sedangkan file media MP4/MP3 juga diekspor ke **`Downloads/UnduhMedia`** melalui `MediaStore.Downloads` di Android 10+ agar muncul di galeri/file manager. Nama file diberi label kualitas/format + kode unik agar file MP4 dan MP3 tidak saling menimpa.
- **Dark Mode, PWA & Mobile Friendly**: Tampilan bersih, mode terang/gelap (tersimpan di `localStorage`), responsif dari HP 375px ke desktop, dapat di-install sebagai PWA (manifest, service worker auto-update, ikon).

---

## Prasyarat & Instalasi `yt-dlp` + `ffmpeg` di Linux

### 1. Ubuntu / Debian

```bash
sudo apt-get update
sudo apt-get install -y ffmpeg python3 python3-venv python3-pip curl nodejs npm
```

Pasang **`yt-dlp`** versi terbaru langsung dari rilis resmi (disarankan agar ekstraktor platform media sosial selalu mutakhir):

```bash
# Opsi A: Melalui binary resmi ke /usr/local/bin (direkomendasikan)
sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
sudo chmod a+rx /usr/local/bin/yt-dlp

# Opsi B: Melalui pip di dalam virtual environment backend (otomatis terpasang dari requirements.txt)
pip install -U yt-dlp
```

### 2. Fedora / RHEL

```bash
sudo dnf install -y ffmpeg-free python3 python3-pip nodejs npm
# (atau aktifkan RPM Fusion untuk build ffmpeg penuh dengan codec tambahan)
pip install -U yt-dlp
```

### 3. Arch Linux / Manjaro

```bash
sudo pacman -S --needed ffmpeg yt-dlp python python-pip nodejs npm
```

### 4. Verifikasi Instalasi

```bash
yt-dlp --version
ffmpeg -version | head -n 1
python3 --version
node --version
```

### Cara Memperbarui `yt-dlp` Jika Ekstraksi Gagal

Platform media sosial sering mengubah struktur halaman mereka. Jika muncul pesan error bahwa `yt-dlp` perlu diperbarui:

```bash
# Jika terpasang sebagai binary resmi
sudo yt-dlp -U

# Jika terpasang via pip di venv backend
source backend/.venv/bin/activate
pip install --upgrade yt-dlp
```

---

## Cara Menjalankan Aplikasi

### 1. Jalankan Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Periksa status backend dan kesiapan `yt-dlp`/`ffmpeg`:

```bash
curl http://localhost:8000/api/health
```

Dokumentasi API interaktif (Swagger UI) tersedia di `http://localhost:8000/docs`.

### 2. Jalankan Frontend (React + Vite)

Buka terminal baru:

```bash
cd frontend
npm install
npm run dev
```

Akses aplikasi melalui browser di `http://localhost:5173`.
Pada mode development, Vite secara otomatis meneruskan (proxy) permintaan `/api/*` ke `http://127.0.0.1:8000`.

---

## Menjalankan dalam 1 Server (Produksi Sederhana)

Untuk penggunaan sehari-hari, backend dapat langsung menyajikan hasil build frontend sehingga cukup **satu port dan satu proses**:

```bash
# 1. Build frontend sekali saja
cd frontend
npm install
npm run build

# 2. Jalankan backend dari root proyek
cd ../backend
source .venv/bin/activate
python main.py            # membaca HOST (default 0.0.0.0) dan PORT (default 8000)
```

Buka `http://localhost:8000` — aplikasi utuh (UI + API) tersedia di satu alamat. Swagger UI tetap dapat diakses di `/docs`.

### Akses dari HP via Wi-Fi Lokal

Karena server mendengarkan di `0.0.0.0`, HP di jaringan Wi-Fi yang sama dapat membuka `http://<IP-komputer>:8000` (cek IP dengan `ip addr` atau `ipconfig`).

CORS sudah dikonfigurasi ramah jaringan lokal: origin `localhost`, `127.0.0.1`, serta rentang privat `192.168.*`, `10.*`, dan `172.16-31.*` dengan port bebas diterima secara default. Untuk pola lain, atur `CORS_ORIGIN_REGEX` di `backend/.env` (lihat `.env.example`).

### Install sebagai PWA di HP

Aplikasi ini adalah **PWA (Progressive Web App)** lengkap dengan manifest, service worker (auto-update), dan ikon:

- **Android (Chrome)**: buka aplikasi, ketuk menu ⋮ → **"Instal aplikasi"** / **"Tambahkan ke layar utama"**.
- **iOS (Safari)**: ketuk tombol **Bagikan** → **"Tambahkan ke Layar Utama"**.

Setelah terpasang, aplikasi berjalan layar penuh seperti aplikasi native dan tetap dapat dibuka meski koneksi baru tersambung kembali (aset UI di-cache; unduhan media selalu lewat jaringan).

> Catatan: agar prompt install muncul, buka melalui `http`/`https` non-localhost dari satu host yang sama (mode 1 server di atas sudah memenuhinya).

---

## Aplikasi Android Native (APK) dengan Capacitor

Frontend React Vite dapat dibungkus menjadi APK Android native menggunakan **Capacitor** dan terhubung ke backend FastAPI cloud (Hugging Face Spaces / Render) atau server lokal.

### Fitur APK

- **Engine lokal (tanpa server)**: di APK, `LocalMediaDownloaderPlugin.java` menjalankan yt-dlp+ffmpeg di perangkat. Hasil disimpan di folder aplikasi **`UnduhMedia`** (`Android/data/com.tsuryuuu.unduhmedia/files/Download/UnduhMedia`) dengan nama `<judul> [720p]-<kode>.<ext>` / `[MP3]-<kode>.<ext>`; jika nama sudah ada ditambah `(1)`, `(2)`, dst. (tidak menimpa file lama). File media MP4/MP3 juga diekspor ke **`Downloads/UnduhMedia`** lewat `MediaStore.Downloads` (Android 10+) agar terlihat di galeri/file manager.
- **Progress + ETA + kecepatan/byte realtime**: UI menampilkan progress bar persen, sisa waktu (`mm:ss` / `jj:mm:ss`), kecepatan (mis. `2,4 MB/dtk`), dan byte terunduh/total bila tersedia. Di Android, notifikasi status bar menampilkan persen + ETA + kecepatan + byte secara throttled dengan aksi **Batalkan**, lalu berubah menjadi notifikasi final saat selesai/gagal/dibatalkan. Izin `POST_NOTIFICATIONS` (Android 13+) diminta saat aplikasi dibuka; bila ditolak, unduhan dan foreground service tetap berjalan (notifikasi tidak tampil).
- **Subtitle (SRT)**: tab **Subtitle (SRT)** tersedia di engine lokal untuk memilih bahasa lalu mengunduh file `.srt` saja ke folder `UnduhMedia` milik aplikasi (`--write-subs --write-auto-subs --sub-format srt --skip-download`) tanpa membuat file media baru.
- **File Terunduh**: tab **File Terunduh** (khusus APK) menampilkan file MP4/MP3/SRT di folder `UnduhMedia` milik aplikasi (`getExternalFilesDir`, bebas scoped storage Android 11–15) terurut terbaru lengkap dengan ukuran, tanggal modifikasi, dan jenis file. Mengetuk file membukanya dengan aplikasi pemutar/pembaca default Android melalui `FileProvider` (`${applicationId}.fileprovider`) + `Intent.ACTION_VIEW`; path traversal ditolak dan web/PWA tidak menampilkan tab ini. Fitur hapus/rename belum tersedia saat ini.
- **Share Intent**: bagikan tautan dari YouTube, Instagram, TikTok, atau X ke **UnduhMedia** melalui share sheet Android. Tautan `http(s)` diekstrak dari teks lalu langsung mengisi kolom input dan mengambil info video, baik saat aplikasi tertutup (cold start) maupun sudah berjalan (warm start). Teks tanpa URL valid menampilkan pesan yang jelas tanpa crash.
- **Mode server (opsional/fallback web)**: tombol **Pengaturan Server** (ikon server di header) menyimpan URL backend (mis. `https://nama-space.hf.space`) di `localStorage`; default `VITE_API_BASE_URL` atau `/api`.
- Di mode server pada aplikasi native, unduhan disimpan ke folder **Dokumen** (jika gagal: cache lalu dialog bagikan/simpan).
- Backend mengizinkan origin WebView Capacitor: `http://localhost`, `https://localhost`, `capacitor://localhost`.

### Ambil File `.apk` dari GitHub Actions (Tanpa Android Studio)

Workflow `.github/workflows/build-apk.yml` otomatis membangun APK di cloud setiap kali ada `push` ke branch `main` (bisa juga dipicu manual):

1. Buka repositori di GitHub → tab **Actions**.
2. Pilih workflow **Build Android APK**.
3. Untuk build manual: klik **Run workflow** → pilih branch `main` → **Run workflow**.
4. Tunggu hingga job selesai (ikon centang hijau).
5. Pada halaman run tersebut, scroll ke bagian **Artifacts** → unduh **`unduhmedia-release-apk`** (berisi `app-release.apk`).
6. Pindahkan/unduh file `.apk` ke HP, lalu instal (izinkan **Instal aplikasi tidak dikenal** bila diminta; pada pemasangan pertama dari APK debug lama, **uninstal sekali** APK lama terlebih dahulu).
7. Buka aplikasi **UnduhMedia**, ketuk ikon **Server** di pojok kanan atas, masukkan URL backend cloud Anda, lalu simpan.

### Signing Release, Auto-Versioning & Migrasi

APK release ditandatangani dengan keystore permanen agar versi baru dapat menimpa versi lama tanpa uninstal. Versi diisi otomatis oleh CI: `versionName = 4.0.<run_number>`, `versionCode = 4000000 + <run_number>` (fallback build lokal `4.0.0` / `4000000`).

Atur 4 repository secrets di GitHub (`Settings → Secrets and variables → Actions`):

| Secret | Isi |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Isi file keystore `.jks` yang di-encode base64 (`base64 -w0 release.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | Password keystore |
| `ANDROID_KEY_ALIAS` | Alias key di keystore |
| `ANDROID_KEY_PASSWORD` | Password key |

Workflow memvalidasi keempat secret, mendekode keystore hanya ke `$RUNNER_TEMP`, dan membangun `assembleRelease`. Build release tanpa kredensial akan gagal dengan pesan jelas.

> **Penting:** Backup file keystore dan semua password di tempat aman di luar repo (mis. password manager). Jika keystore/password hilang, semua update APK berikutnya tidak bisa ditandatangani dengan identitas yang sama sehingga pengguna harus uninstal lalu memasang ulang. Jangan pernah meng-commit `*.jks`, `*.keystore`, atau `keystore.properties`.

**Migrasi dari APK debug lama:** APK debug ditandatangani debug keystore yang berbeda, sehingga APK release pertama tidak bisa menimpanya. Uninstal sekali APK debug lama, pasang APK release, lalu update antarrilis berikutnya berjalan normal tanpa uninstal.

### Build APK Lokal (Opsional)

Membutuhkan Java 21 (JDK 21) dan Android SDK (mis. via `sudo pacman -S jdk21-openjdk android-sdk` di Arch Linux). Untuk build release lokal, siapkan `frontend/android/keystore.properties` (diabaikan Git):

```properties
storeFile=/path/keystore/release.jks
storePassword=...
keyAlias=...
keyPassword=...
```

`storeFile` relatif terhadap folder `frontend/android/` atau gunakan path absolut. Alternatifnya set environment variable `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, serta opsional `VERSION_NAME` dan `VERSION_CODE`.

```bash
cd frontend
npm install
npm run lint
npm run build
npx cap sync android
cd android
./gradlew assembleRelease
# Hasil: app/build/outputs/apk/release/app-release.apk
```

Untuk verifikasi cepat tanpa signing, build debug tetap tersedia lewat `./gradlew assembleDebug` (bukan untuk rilis).

---

## Deploy dengan Docker

```bash
docker build -t unduhmedia .
docker run -p 8000:7860 unduhmedia
```

Image memakai build multi-stage: frontend dibangun dengan Node 20, lalu runtime `python:3.12-slim` + `ffmpeg` + `yt-dlp` terbaru. Default `PORT=7860` mengikuti ketentuan Hugging Face Spaces dan dapat dioverride (mis. `-e PORT=8000`).

### Deploy ke Hugging Face Spaces

1. Buat Space baru dengan SDK **Docker**.
2. Push repositori ini ke Space (Dockerfile di root otomatis terdeteksi).
3. Space akan listen di port 7860 sesuai default `ENV PORT` — tanpa konfigurasi tambahan.

### Deploy ke Render / platform serupa

- **Environment**: gunakan `PORT` yang disuntik platform (sudah dibaca `main.py`), atau set Build Command `docker build` dengan Docker runtime.
- Tidak ada penyimpanan persisten yang dibutuhkan: file sementara streaming dibersihkan otomatis setelah selesai.

### Opsi Split-Host (Backend & Frontend Terpisah)

Jika frontend di-host terpisah dari backend, arahkan API saat build frontend:

```bash
VITE_API_BASE_URL=https://api.domain-anda.com npm run build
```

Tanpa variabel ini (pilihan default dan disarankan), frontend memakai path relatif `/api` dan berjalan dalam mode 1 server.

---

## Referensi Endpoint API

### `GET /api/health`
Mengembalikan status server serta ketersediaan dan versi `yt-dlp` dan `ffmpeg`.

### `POST /api/info`
Mengambil metadata video/audio tanpa mengunduh file media.

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
}
```

**Response (`200 OK`):**
Berisi informasi `id`, `title`, `platform`, `platform_label`, `thumbnail`, `duration`, `uploader`, `view_count`, `webpage_url`, serta array `formats` (`video` MP4 per resolusi & `audio` MP3).

### `GET /api/download?url=...&format_id=...`
Mengalirkan file video atau audio langsung ke browser pengguna dengan header `Content-Disposition: attachment`.

Nilai `format_id` yang didukung:
- `mp3-320`, `mp3-256`, `mp3-192`, `mp3-160`, `mp3-128`, `mp3-96`, `mp3-64` — ekstraksi/konversi audio ke MP3 via `ffmpeg`.
- `video-<tinggi>` (mis. `video-1080`, `video-720`, `video-480`, `video-360`) — pilih kualitas MP4 sesuai resolusi (video+audio digabung bila perlu).
- `best` — kualitas MP4 terbaik yang tersedia.
- Format ID spesifik dari hasil `/api/info` (divalidasi regex ketat). Engine lokal APK juga menerima selector `height:<tinggi>` (mis. `height:1080`).

---

## Menjalankan Pengujian Otomatis Backend

```bash
cd backend
pytest -v
```

---

## Pemecahan Masalah Umum

| Gejala | Penyebab & Solusi |
| --- | --- |
| `ffmpeg` tidak ditemukan / konversi MP3 gagal | Instal `ffmpeg` (`sudo apt-get install -y ffmpeg`) dan pastikan ada di `PATH`. |
| Video gagal diambil pada platform tertentu | Jalankan `yt-dlp -U` atau `pip install -U yt-dlp`, lalu restart server. APK lokal juga mencoba update yt-dlp saat inisialisasi (jika online). |
| Akun privat / konten dibatasi usia | Konten privat/login-only tidak bisa diakses tanpa izin/cookies pemilik. |
| Error CORS di browser | Mode 1 server tidak butuh CORS. Untuk split-host, set `CORS_ORIGINS`/`CORS_ORIGIN_REGEX` di `backend/.env` (default mengizinkan localhost & LAN `192.168.*`/`10.*`/`172.16-31.*`). |
| MP4 HD lambat / butuh waktu gabung | YouTube memisah stream video HD dan audio; `ffmpeg` menggabungkan agar gambar+suara sinkron. |
| Unduhan APK tidak muncul / tertimpa | File disimpan di folder aplikasi `UnduhMedia` dengan nama berlabel kualitas/format + kode unik; jika nama sama tetap ada, ditambah `(1)`, `(2)`, dst. File media MP4/MP3 juga diekspor ke `Downloads/UnduhMedia` via MediaStore di Android 10+; subtitle `.srt` hanya ada di folder aplikasi (tab **File Terunduh**). |
| Catatan Legal | Gunakan hanya untuk konten milik sendiri, berlisensi bebas, atau yang punya izin pemilik hak cipta sesuai ketentuan platform. |
