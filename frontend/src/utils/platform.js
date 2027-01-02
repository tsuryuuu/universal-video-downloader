export const SUPPORTED_PLATFORMS = [
  {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    badgeClass:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/12 dark:text-red-300 dark:border-red-500/25',
    hosts: [
      'youtube.com',
      'www.youtube.com',
      'm.youtube.com',
      'music.youtube.com',
      'youtu.be',
      'youtube-nocookie.com',
      'www.youtube-nocookie.com',
    ],
    example: 'https://www.youtube.com/watch?v=...',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25',
    hosts: ['instagram.com', 'www.instagram.com', 'm.instagram.com'],
    example: 'https://www.instagram.com/reel/...',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/12 dark:text-blue-300 dark:border-blue-500/25',
    hosts: [
      'facebook.com',
      'www.facebook.com',
      'm.facebook.com',
      'web.facebook.com',
      'fb.watch',
      'fb.com',
      'www.fb.com',
    ],
    example: 'https://www.facebook.com/watch/?v=...',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    badgeClass:
      'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-700/40 dark:text-slate-200 dark:border-slate-600/50',
    hosts: [
      'tiktok.com',
      'www.tiktok.com',
      'm.tiktok.com',
      'vt.tiktok.com',
      'vm.tiktok.com',
    ],
    example: 'https://www.tiktok.com/@user/video/...',
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    shortLabel: 'X / Twitter',
    badgeClass:
      'bg-zinc-100 text-zinc-800 border-zinc-200 dark:bg-zinc-700/40 dark:text-zinc-200 dark:border-zinc-600/50',
    hosts: [
      'x.com',
      'www.x.com',
      'mobile.x.com',
      'twitter.com',
      'www.twitter.com',
      'mobile.twitter.com',
    ],
    example: 'https://x.com/user/status/...',
  },
];

export function getPlatformMeta(platformId) {
  return SUPPORTED_PLATFORMS.find((item) => item.id === platformId) || null;
}

/**
 * Mendeteksi platform media sosial secara real-time saat pengguna mengetik atau menempel URL.
 */
export function detectPlatform(rawInput) {
  const value = (rawInput || '').trim();
  if (!value) {
    return null;
  }

  let parsed;
  try {
    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  for (const platform of SUPPORTED_PLATFORMS) {
    if (platform.hosts.includes(host)) {
      return platform;
    }
  }
  return null;
}

export function validateUrlClient(rawInput) {
  const value = (rawInput || '').trim();
  if (!value) {
    return 'Mohon masukkan atau tempel tautan video terlebih dahulu.';
  }

  if (/\s/.test(value)) {
    return 'Tautan tidak boleh mengandung spasi. Pastikan hanya menempelkan satu URL.';
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return 'Format tautan tidak valid. Pastikan diawali dengan https:// atau http://.';
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return 'Tautan harus diawali dengan https:// atau http://.';
  }

  const platform = detectPlatform(value);
  if (!platform) {
    return 'Platform belum didukung. Gunakan tautan dari YouTube, Instagram, Facebook, TikTok, atau X (Twitter).';
  }

  return null;
}

export function formatDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function formatEta(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return 'Otomatis';
  }
  if (bytes < 1024 * 1024) {
    return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `~${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `~${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return null;
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  const digits = value >= 100 ? 0 : 1;
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} ${units[unit]}`;
}

export function formatSpeed(bytesPerSec) {
  if (
    typeof bytesPerSec !== 'number' ||
    !Number.isFinite(bytesPerSec) ||
    bytesPerSec <= 0
  ) {
    return null;
  }
  const formatted = formatBytes(bytesPerSec);
  return formatted ? `${formatted}/dtk` : null;
}

export function formatViewCount(views) {
  if (typeof views !== 'number' || !Number.isFinite(views) || views < 0) {
    return null;
  }
  if (views >= 1_000_000_000) {
    return `${(views / 1_000_000_000).toFixed(1).replace('.0', '')} M tayangan`;
  }
  if (views >= 1_000_000) {
    return `${(views / 1_000_000).toFixed(1).replace('.0', '')} jt tayangan`;
  }
  if (views >= 1_000) {
    return `${(views / 1_000).toFixed(1).replace('.0', '')} rb tayangan`;
  }
  return `${views.toLocaleString('id-ID')} tayangan`;
}
