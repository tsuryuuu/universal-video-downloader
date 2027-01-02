import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const LocalMediaDownloader = registerPlugin('LocalMediaDownloader');

const SERVER_URL_STORAGE_KEY = 'unduhmedia-server-url';
const ENV_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function normalizeServerUrl(value) {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed.replace(/\/+$/, '') || '/';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function readStoredServerUrl() {
  try {
    const stored = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (stored !== null) return normalizeServerUrl(stored);
  } catch {
    // Abaikan jika storage dibatasi
  }
  return ENV_API_BASE;
}

let currentApiBase = readStoredServerUrl();

export function getApiBaseUrl() {
  return currentApiBase;
}

export function setApiBaseUrl(value) {
  const normalized = normalizeServerUrl(value);
  currentApiBase = normalized;
  try {
    if (normalized && normalized !== ENV_API_BASE) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika storage dibatasi
  }
  return normalized;
}

export function getDefaultApiBaseUrl() {
  return ENV_API_BASE;
}

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/**
 * Engine lokal (youtubedl-android tertanam di APK) aktif ketika berjalan di
 * Android native dan pengguna tidak mengatur Server URL opsional.
 */
export function isLocalEngineActive() {
  return isNativeApp() && !currentApiBase;
}

/**
 * Berlangganan event progres unduhan dari engine lokal (plugin Android).
 * Mengembalikan fungsi untuk berhenti berlangganan.
 */
export async function addDownloadProgressListener(callback) {
  if (!isNativeApp()) {
    return () => {};
  }
  try {
    const handle = await LocalMediaDownloader.addListener('downloadProgress', (data) => {
      callback(data);
    });
    return typeof handle?.remove === 'function' ? handle.remove.bind(handle) : () => {};
  } catch (err) {
    console.warn('Gagal mendaftarkan listener downloadProgress:', err);
    return () => {};
  }
}

function localEngineError(err, fallbackMessage) {
  const message = err?.message || err?.errorMessage || fallbackMessage;
  const error = new Error(message);
  const canceled = err?.code === 'CANCELED' || /dibatalkan/i.test(message);
  error.hint = canceled
    ? 'Tekan Coba lagi untuk melanjutkan unduhan.'
    : err?.hint || 'Periksa koneksi internet dan pastikan tautan bersifat publik, lalu coba lagi.';
  error.code = canceled ? 'CANCELED' : 'LOCAL_ENGINE_ERROR';
  return error;
}

let activeDownloadAbortController = null;

function isAbortError(err) {
  return err?.name === 'AbortError';
}

function canceledDownloadError() {
  const error = new Error('Unduhan dibatalkan.');
  error.hint = 'Tekan Coba lagi untuk melanjutkan unduhan.';
  error.code = 'CANCELED';
  return error;
}

/**
 * Membatalkan unduhan media yang sedang berjalan.
 * Engine lokal memakai destroyProcessById di plugin; mode server membatalkan fetch aktif.
 */
export async function cancelActiveDownload() {
  if (isLocalEngineActive()) {
    try {
      const result = await LocalMediaDownloader.cancelDownload();
      return Boolean(result?.canceled);
    } catch (err) {
      console.warn('Gagal membatalkan unduhan lokal:', err);
      return false;
    }
  }
  if (activeDownloadAbortController) {
    activeDownloadAbortController.abort();
    activeDownloadAbortController = null;
    return true;
  }
  return false;
}

function nativeStorageError(err, fallbackMessage) {
  const message = err?.message || err?.errorMessage || fallbackMessage;
  const error = new Error(message);
  error.hint = err?.hint || null;
  error.code = 'LOCAL_ENGINE_ERROR';
  return error;
}

/**
 * Daftar file MP4/MP3/SRT di folder Download/UnduhMedia (khusus APK Android).
 */
export async function listDownloads() {
  if (!isNativeApp()) {
    const error = new Error('Daftar file hanya tersedia di aplikasi Android UnduhMedia.');
    error.code = 'LOCAL_ENGINE_ERROR';
    throw error;
  }
  try {
    const result = await LocalMediaDownloader.listDownloads();
    return Array.isArray(result?.files) ? result.files : [];
  } catch (err) {
    console.warn('Gagal memuat daftar file terunduh:', err);
    throw nativeStorageError(err, 'Gagal memuat daftar file terunduh.');
  }
}

/**
 * Membuka file hasil unduhan dengan aplikasi pemutar/pembaca default Android.
 */
export async function openDownloadedFile(filename) {
  if (!isNativeApp()) {
    const error = new Error('Membuka file hanya tersedia di aplikasi Android UnduhMedia.');
    error.code = 'LOCAL_ENGINE_ERROR';
    throw error;
  }
  try {
    return await LocalMediaDownloader.openDownloadedFile({ filename });
  } catch (err) {
    console.warn('Gagal membuka file terunduh:', err);
    throw nativeStorageError(err, 'Gagal membuka file.');
  }
}

/**
 * Mengambil URL yang diantrikan dari Share Intent saat aplikasi baru dibuka.
 */
export async function consumePendingShare() {
  if (!isNativeApp()) {
    return { hasPending: false, url: null };
  }
  try {
    const result = await LocalMediaDownloader.consumePendingShare();
    return {
      hasPending: Boolean(result?.hasPending),
      url: typeof result?.url === 'string' ? result.url : null,
    };
  } catch (err) {
    console.warn('Gagal membaca pending share:', err);
    return { hasPending: false, url: null };
  }
}

/**
 * Berlangganan event shareReceived ketika aplikasi sudah berjalan.
 */
export async function addShareListener(callback) {
  if (!isNativeApp()) {
    return () => {};
  }
  try {
    const handle = await LocalMediaDownloader.addListener('shareReceived', (data) => {
      callback({
        url: typeof data?.url === 'string' ? data.url : null,
      });
    });
    return typeof handle?.remove === 'function' ? handle.remove.bind(handle) : () => {};
  } catch (err) {
    console.warn('Gagal mendaftarkan listener shareReceived:', err);
    return () => {};
  }
}

function apiUrl(path) {
  return `${currentApiBase}${path}`;
}

function networkErrorHint() {
  if (isNativeApp() && !currentApiBase) {
    return 'Buka pengaturan server di pojok kanan atas lalu masukkan URL backend cloud Anda (contoh: https://nama-space.hf.space).';
  }
  return 'Pastikan server FastAPI dapat diakses, URL server benar, dan konfigurasi CORS mengizinkan alamat ini.';
}

async function parseErrorResponse(response) {
  try {
    const data = await response.json();
    if (data?.error?.message) {
      return {
        message: data.error.message,
        hint: data.error.hint || null,
        code: data.error.code || 'API_ERROR',
      };
    }
    if (typeof data?.detail === 'string') {
      return {
        message: data.detail,
        hint: null,
        code: 'API_ERROR',
      };
    }
  } catch {
    // Abaikan jika body bukan JSON
  }

  if (response.status === 404) {
    return {
      message: 'Endpoint atau konten tidak ditemukan.',
      hint: 'Pastikan server backend sedang berjalan dengan benar.',
      code: 'NOT_FOUND',
    };
  }
  if (response.status >= 500) {
    return {
      message: 'Server sedang mengalami kendala saat memproses permintaan.',
      hint: 'Pastikan yt-dlp dan ffmpeg sudah terpasang serta diperbarui.',
      code: 'SERVER_ERROR',
    };
  }
  return {
    message: 'Gagal memproses tautan. Silakan coba lagi.',
    hint: null,
    code: 'UNKNOWN_ERROR',
  };
}

export async function checkBackendHealth(signal) {
  const response = await fetch(apiUrl('/api/health'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error('Backend tidak merespons');
  }
  return response.json();
}

export async function fetchMediaInfo(url, signal) {
  if (isLocalEngineActive()) {
    try {
      const result = await LocalMediaDownloader.getVideoInfo({ url });
      return result?.info ?? result;
    } catch (err) {
      throw localEngineError(err, 'Engine lokal gagal mengambil informasi video.');
    }
  }

  let response;
  try {
    response = await fetch(apiUrl('/api/info'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    const networkError = new Error('Tidak dapat terhubung ke server backend.');
    networkError.hint = networkErrorHint();
    networkError.code = 'NETWORK_ERROR';
    throw networkError;
  }

  if (!response.ok) {
    const parsed = await parseErrorResponse(response);
    const apiError = new Error(parsed.message);
    apiError.hint = parsed.hint;
    apiError.code = parsed.code;
    throw apiError;
  }

  return response.json();
}

export async function downloadSubtitles(url, filename, language) {
  if (!isLocalEngineActive()) {
    const error = new Error('Unduhan subtitle hanya tersedia di aplikasi Android UnduhMedia.');
    error.hint = 'Buka APK UnduhMedia lalu coba lagi dari engine lokal.';
    error.code = 'LOCAL_ENGINE_ERROR';
    throw error;
  }
  try {
    const result = await LocalMediaDownloader.downloadSubtitle({
      url,
      filename,
      language: language || '',
    });
    const files = Array.isArray(result?.files) ? result.files : [];
    return {
      filename: result?.filename || files[0]?.filename || null,
      files,
      location: result?.dir || 'Download/UnduhMedia',
    };
  } catch (err) {
    throw localEngineError(err, 'Engine lokal gagal mengunduh subtitle.');
  }
}

export function buildDownloadUrl(url, formatId) {
  const params = new URLSearchParams({
    url,
    format_id: formatId || 'best',
  });
  return apiUrl(`/api/download?${params.toString()}`);
}

function resolveFilenameFromHeaders(headers, fallbackName) {
  const encodedHeaderName = headers.get('X-Media-Filename');
  if (encodedHeaderName) {
    try {
      return decodeURIComponent(encodedHeaderName);
    } catch {
      return encodedHeaderName;
    }
  }
  const disposition = headers.get('Content-Disposition') || '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }
  return fallbackName;
}

function triggerAnchorDownload(href, filename) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca data media.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

async function saveBlobToDevice(blob, filename) {
  const base64 = await blobToBase64(blob);
  try {
    await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    return { location: 'Dokumen' };
  } catch {
    const cached = await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: filename,
      files: [cached.uri],
      dialogTitle: 'Simpan atau bagikan file',
    });
    return { location: 'Aplikasi' };
  }
}

async function triggerNativeDownload(downloadEndpoint, fallbackName, signal) {
  let response;
  try {
    response = await fetch(downloadEndpoint, { method: 'GET', signal });
  } catch (err) {
    if (isAbortError(err)) {
      throw canceledDownloadError();
    }
    const networkError = new Error('Koneksi ke server unduhan terputus.');
    networkError.hint = networkErrorHint();
    networkError.code = 'NETWORK_ERROR';
    throw networkError;
  }

  if (!response.ok) {
    const parsed = await parseErrorResponse(response);
    const apiError = new Error(parsed.message);
    apiError.hint = parsed.hint;
    apiError.code = parsed.code;
    throw apiError;
  }

  const filename = resolveFilenameFromHeaders(response.headers, fallbackName);
  let blob;
  try {
    blob = await response.blob();
  } catch (err) {
    if (isAbortError(err)) {
      throw canceledDownloadError();
    }
    throw err;
  }
  const { location } = await saveBlobToDevice(blob, filename);
  return { filename, size: blob.size, location };
}

/**
 * Memicu unduhan langsung dari streaming endpoint backend.
 * Di APK Android (Capacitor) file disimpan ke penyimpanan perangkat.
 * Di web: validasi via HEAD lalu anchor langsung agar browser mengalirkan
 * file tanpa mem-buffer seluruh video di RAM (penting untuk perangkat mobile).
 * Fallback: bila HEAD gagal/tidak tersedia (network error, 4xx, 5xx), lanjut ke
 * GET penuh + blob — status sukses/gagal ditentukan dari respons GET, bukan HEAD.
 */
export async function triggerStreamDownload(url, formatId, fallbackName = 'media.mp4') {
  if (isLocalEngineActive()) {
    try {
      const audioOnly = /^mp3-/i.test(formatId || '');
      const result = await LocalMediaDownloader.downloadMedia({
        url,
        formatId: formatId || 'best',
        audioOnly,
        filename: fallbackName,
      });
      return {
        filename: result?.filename || fallbackName,
        size: typeof result?.size === 'number' ? result.size : null,
        location: 'Download/UnduhMedia',
      };
    } catch (err) {
      throw localEngineError(err, 'Engine lokal gagal mengunduh file media.');
    }
  }

  const downloadEndpoint = buildDownloadUrl(url, formatId);
  const controller = new AbortController();
  activeDownloadAbortController = controller;

  try {
    if (isNativeApp()) {
      return await triggerNativeDownload(downloadEndpoint, fallbackName, controller.signal);
    }

    let headResponse;
    try {
      headResponse = await fetch(downloadEndpoint, { method: 'HEAD', signal: controller.signal });
    } catch (err) {
      if (isAbortError(err)) {
        throw canceledDownloadError();
      }
      headResponse = null;
    }

    if (headResponse && headResponse.ok) {
      const filename = resolveFilenameFromHeaders(headResponse.headers, fallbackName);
      triggerAnchorDownload(downloadEndpoint, filename);
      return { filename, size: null };
    }

    let response;
    try {
      response = await fetch(downloadEndpoint, { method: 'GET', signal: controller.signal });
    } catch (err) {
      if (isAbortError(err)) {
        throw canceledDownloadError();
      }
      const networkError = new Error('Koneksi ke server unduhan terputus.');
      networkError.hint = networkErrorHint();
      networkError.code = 'NETWORK_ERROR';
      throw networkError;
    }

    if (!response.ok) {
      const parsed = await parseErrorResponse(response);
      const apiError = new Error(parsed.message);
      apiError.hint = parsed.hint;
      apiError.code = parsed.code;
      throw apiError;
    }

    const filename = resolveFilenameFromHeaders(response.headers, fallbackName);
    let blob;
    try {
      blob = await response.blob();
    } catch (err) {
      if (isAbortError(err)) {
        throw canceledDownloadError();
      }
      throw err;
    }
    const objectUrl = window.URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, filename);
    setTimeout(() => window.URL.revokeObjectURL(objectUrl), 10000);

    return { filename, size: blob.size };
  } finally {
    if (activeDownloadAbortController === controller) {
      activeDownloadAbortController = null;
    }
  }
}
