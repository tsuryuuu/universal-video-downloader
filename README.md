# UnduhMedia — Universal Social Media Video Downloader

Aplikasi web modern berbasis arsitektur **Client-Server** untuk mengambil metadata dan mengunduh video atau audio (MP4 / MP3) dari berbagai platform media sosial (**YouTube, Instagram Reels/Post, Facebook, TikTok, dan X/Twitter**) menggunakan engine open-source **`yt-dlp`** dan **`ffmpeg`** secara mandiri (tanpa layanan pihak ketiga berbayar).

## Arsitektur Proyek

```text
universal-video-downloader/
├── backend/                  # FastAPI + yt-dlp + ffmpeg streaming engine
│   ├── main.py               # Entrypoint FastAPI, CORS, /api/health, /api/info, /api/download
│   ├── validators.py         # Validasi URL ketat, allowlist domain, sanitasi anti-injection
│   ├── media_service.py      # Eksekusi yt-dlp/ffmpeg aman (tanpa shell=True) & streaming generator
│   ├── tests/
│   │   └── test_api.py       # Pengujian otomatis keamanan, validasi, error handling, dan CORS
│   ├── requirements.txt      # Dependensi Python
│   └── .env.example          # Template konfigurasi environment
└── frontend/                 # React + Vite + Tailwind CSS + Lucide Icons
    ├── index.html
    ├── package.json
    ├── vite.config.js        # Konfigurasi Vite + proxy /api ke backend dev
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── utils/platform.js # Deteksi platform real-time & formatter durasi/ukuran
        ├── services/api.js   # Klien HTTP API & pemetaan pesan error ramah pengguna
        └── components/       # Header, UrlInputCard, PreviewCard, LoadingSkeleton, dll.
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
- **Dark Mode & Mobile Friendly**: Tampilan bersih, mendukung mode terang/gelap (tersimpan di `localStorage`), dan responsif dari layar HP `375px` hingga desktop.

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

Jika backend berjalan di URL berbeda saat produksi, atur environment variable saat build frontend:

```bash
VITE_API_BASE_URL=https://api.domain-anda.com npm run build
```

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
| Error CORS di browser | Pastikan origin frontend sudah terdaftar pada variabel `CORS_ORIGINS` di `backend/.env`. |
| Penggabungan 1080p MP4 lebih lambat | YouTube/platform modern memisahkan stream video HD dan audio; `ffmpeg` menggabungkannya agar hasil unduhan memiliki gambar dan suara sinkron. |
| Catatan Legal | Gunakan aplikasi ini secara bertanggung jawab untuk konten milik pribadi, berlisensi bebas, atau yang telah mendapat izin dari pemilik hak cipta sesuai ketentuan layanan masing-masing platform. |
