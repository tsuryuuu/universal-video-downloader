# --- Stage 1: Build frontend (React + Vite) ---
FROM node:20-slim AS build

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Stage 2: Runtime (Python + FastAPI + yt-dlp + ffmpeg) ---
FROM python:3.12-slim

# ffmpeg untuk konversi/penggabungan media; curl untuk healthcheck opsional
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# yt-dlp di-pip-install agar mudah diperbarui saat extractor platform usang
RUN pip install --no-cache-dir -U yt-dlp

COPY backend/ ./
COPY --from=build /app/frontend/dist /app/frontend/dist

# HF Spaces mewajibkan port 7860; dapat dioverride (mis. Render memakai $PORT)
ENV PORT=7860 \
    HOST=0.0.0.0 \
    PYTHONUNBUFFERED=1

EXPOSE 7860

# Memakai runner dari main.py yang membaca HOST/PORT
CMD ["python", "main.py"]
