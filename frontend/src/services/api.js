const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

function apiUrl(path) {
  return `${RAW_API_BASE}${path}`;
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
    networkError.hint =
      'Pastikan server FastAPI sudah berjalan di port 8000 dan konfigurasi CORS mengizinkan alamat ini.';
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

/**
 * Memicu unduhan langsung dari streaming endpoint backend.
 * Utama: validasi ringan via HEAD lalu anchor langsung agar browser mengalirkan
 * file tanpa mem-buffer seluruh video di RAM (penting untuk perangkat mobile).
 * Fallback: GET penuh + blob bila HEAD tidak tersedia.
 */
export async function triggerStreamDownload(url, formatId, fallbackName = 'media.mp4') {
  const downloadEndpoint = buildDownloadUrl(url, formatId);

  let headResponse = null;
  try {
    headResponse = await fetch(downloadEndpoint, { method: 'HEAD' });
  } catch {
    headResponse = null;
  }

  if (headResponse && headResponse.ok) {
    const filename = resolveFilenameFromHeaders(headResponse.headers, fallbackName);
    triggerAnchorDownload(downloadEndpoint, filename);
    return { filename, size: null };
  }

  if (headResponse && headResponse.status >= 400 && headResponse.status < 500) {
    const errorResponse = await fetch(downloadEndpoint, { method: 'GET' });
    const parsed = await parseErrorResponse(errorResponse);
    const apiError = new Error(parsed.message);
    apiError.hint = parsed.hint;
    apiError.code = parsed.code;
    throw apiError;
  }

  let response;
  try {
    response = await fetch(downloadEndpoint, { method: 'GET' });
  } catch {
    const networkError = new Error('Koneksi ke server unduhan terputus.');
    networkError.hint = 'Periksa koneksi internet dan pastikan server backend tetap aktif.';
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
  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  triggerAnchorDownload(objectUrl, filename);
  setTimeout(() => window.URL.revokeObjectURL(objectUrl), 10000);

  return { filename, size: blob.size };
}
