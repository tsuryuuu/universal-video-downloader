# UnduhMedia — Universal Social Media Video Downloader

Aplikasi web modern berbasis arsitektur **Client-Server** untuk mengambil metadata dan mengunduh video atau audio (MP4 / MP3) dari berbagai platform media sosial (**YouTube, Instagram Reels/Post, Facebook, TikTok, dan X/Twitter**) menggunakan engine open-source **`yt-dlp`** dan **`ffmpeg`** secara mandiri (tanpa layanan pihak ketiga berbayar).

## Arsitektur Proyek

```text
universal-video-downloader/
├── backend/                  # FastAPI + yt-dlp + ffmpeg streaming engine
│   ├── main.py               # Entrypoint FastAPI, CORS, /api/health, /api/info, /api/download,
│   │                         # penyajian frontend/dist di root "/", runner uvicorn (HOST/PORT)
│   ├── validators.py         # Validasi URL ketat, allowlist domain, sanitasi anti-injection
│   ├── media_service.py      # Eksekusi yt-dlp/ffmpeg aman (tanpa shell=True) & streaming generator
│   ├── tests/
│   │   └── test_api.py       # Pengujian otomatis keamanan, validasi, error handling, dan CORS
│   ├── requirements.txt      # Dependensi Python
│   └── .env.example          # Template konfigurasi environment
├── frontend/                 # React + Vite + Tailwind CSS + Lucide Icons (PWA)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js        # Konfigurasi Vite + PWA (manifest, service worker) + proxy dev /api
│   ├── public/               # favicon.svg & ikon PWA (192/512, maskable, apple-touch-icon)
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       ├── main.jsx
│       ├── utils/platform.js # Deteksi platform real-time & formatter durasi/ukuran
│       ├── services/api.js   # Klien HTTP API & pemetaan pesan error ramah pengguna
│       └── components/       # Header, UrlInputCard, PreviewCard, LoadingSkeleton, dll.
├── Dockerfile                # Build multi-stage: Node (frontend) → Python + ffmpeg + yt-dlp
└── .dockerignore
```

## Fitur Utama

- **Deteksi Platform Otomatis**: Mengenali tautan YouTube, Instagram, Facebook, TikTok, dan X/Twitter secara real-time lengkap dengan ikon dan badge platform.
- **Input Cepat & Responsif**: Kolom input URL besar di tengah dengan tombol **Tempel** (Clipboard API), **Bersihkan**, dan dukungan tekan `Enter`.
- **Preview Card Lengkap**: Menampilkan thumbnail, judul video, nama kreator/channel, durasi, jumlah tayangan, dan pilihan tab **Video (MP4)** maupun **Audio (MP3)**.
- **Streaming Langsung (Tanpa Penuh Disk)**: Endpoint `/api/download` mengalirkan data media langsung ke browser menggunakan header `Content-Disposition: attachment` sehingga server tidak menumpuk file sementara untuk streaming tunggal/audio. Untuk penggabungan stream video + audio terpisah (misal YouTube 1080p MP4), `ffmpeg` menggabungkannya secara otomatis dan langsung menghapus file sementara segera setelah respons selesai (bahkan jika pengguna membatalkan unduhan).
- **Keamanan Berlapis**:
  - Tidak pernah menggunakan `shell=True` saat memanggil `yt-dlp` atau `ffmpeg`.
  - Validasi skema (`http`/`https`), pencegahan kredensial URL, larangan IP privat/localhost (anti-SSRF), dan allowlist domain platform media sosial.
  - Validasi ketat `format_id` serta pemisahan argumen `--` agar URL tidak pernah dianggap sebagai flag CLI.
  - Header CORS terkonfigurasi dan pesan error dalam bahasa Indonesia yang ramah pengguna.
- **Dark Mode, PWA & Mobile Friendly**: Tampilan bersih, mendukung mode terang/gelap (tersimpan di `localStorage`), responsif dari layar HP `375px` hingga desktop, dapat di-install sebagai aplikasi (PWA) dengan manifest, service worker auto-update, dan ikon khusus.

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

- Tombol **Pengaturan Server** (ikon server di header) untuk memasukkan/mengganti URL backend cloud, mis. `https://nama-space.hf.space`. URL disimpan di `localStorage` perangkat; default-nya mengikuti `VITE_API_BASE_URL` atau path relatif `/api` saat dibuka di web.
- Saat berjalan sebagai aplikasi Android (`Capacitor.isNativePlatform()`), file MP4/MP3 diunduh langsung ke penyimpanan HP (folder **Dokumen**; bila gagal, disimpan ke cache aplikasi lalu dibuka dialog bagikan/simpan).
- Backend sudah mengizinkan origin bawaan WebView Capacitor: `http://localhost`, `https://localhost`, dan `capacitor://localhost`.

### Ambil File `.apk` dari GitHub Actions (Tanpa Android Studio)

Workflow `.github/workflows/build-apk.yml` otomatis membangun APK di cloud setiap kali ada `push` ke branch `main` (bisa juga dipicu manual):

1. Buka repositori di GitHub → tab **Actions**.
2. Pilih workflow **Build Android APK**.
3. Untuk build manual: klik **Run workflow** → pilih branch `main` → **Run workflow**.
4. Tunggu hingga job selesai (ikon centang hijau).
5. Pada halaman run tersebut, scroll ke bagian **Artifacts** → unduh **`unduhmedia-debug-apk`** (berisi `app-debug.apk`).
6. Pindahkan/unduh file `.apk` ke HP, lalu instal (izinkan **Instal aplikasi tidak dikenal** bila diminta).
7. Buka aplikasi **UnduhMedia**, ketuk ikon **Server** di pojok kanan atas, masukkan URL backend cloud Anda, lalu simpan.

### Build APK Lokal (Opsional)

Membutuhkan JDK 17 dan Android SDK (mis. via `sudo pacman -S jdk17-openjdk android-sdk` di Arch Linux):

```bash
cd frontend
npm install
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
# Hasil: app/build/outputs/apk/debug/app-debug.apk
```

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
- `mp3-320`, `mp3-192`, `mp3-128` — ekstraksi dan konversi audio ke MP3 melalui `ffmpeg`.
- `video-<tinggi>` (misal `video-1080`, `video-720`, `video-480`, `video-360`) — memilih kualitas video MP4 terbaik sesuai resolusi (beserta audio terbaik yang digabungkan bila perlu).
- `best` — kualitas MP4 terbaik yang tersedia.
- Format ID spesifik dari hasil `/api/info` (divalidasi dengan regex ketat).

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
| `ffmpeg` tidak ditemukan / konversi MP3 gagal | Instal `ffmpeg` dengan `sudo apt-get install -y ffmpeg` dan pastikan tersedia di `PATH`. |
| Video gagal diambil pada platform tertentu | Jalankan `yt-dlp -U` atau `pip install -U yt-dlp`, lalu restart server backend. |
| Akun privat / konten dibatasi usia | Beberapa platform mewajibkan login. Konten privat tidak dapat diakses tanpa izin/cookies pemilik. |
| Error CORS di browser | Mode 1 server tidak memerlukan CORS. Untuk mode split-host, pastikan origin frontend terdaftar pada `CORS_ORIGINS` di `backend/.env`, atau gunakan `CORS_ORIGIN_REGEX` untuk pola origin dinamis (default sudah mengizinkan jaringan lokal `192.168.*`/`10.*`/`172.16-31.*`). |
| Penggabungan 1080p MP4 lebih lambat | YouTube/platform modern memisahkan stream video HD dan audio; `ffmpeg` menggabungkannya agar hasil unduhan memiliki gambar dan suara sinkron. |
| Catatan Legal | Gunakan aplikasi ini secara bertanggung jawab untuk konten milik pribadi, berlisensi bebas, atau yang telah mendapat izin dari pemilik hak cipta sesuai ketentuan layanan masing-masing platform. |
