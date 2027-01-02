import { useEffect, useState } from 'react';
import {
  AlertCircle,
  File,
  FileText,
  Film,
  FolderOpen,
  Loader2,
  Music,
  RefreshCw,
} from 'lucide-react';
import { listDownloads, openDownloadedFile } from '../services/api.js';

function formatSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = value >= 100 ? 0 : 1;
  return `${value.toFixed(precision).replace('.', ',')} ${units[unitIndex]}`;
}

function formatModified(modifiedAt) {
  if (typeof modifiedAt !== 'number' || !Number.isFinite(modifiedAt) || modifiedAt <= 0) {
    return 'Tanggal tidak tersedia';
  }
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(modifiedAt));
  } catch {
    return new Date(modifiedAt).toLocaleDateString('id-ID');
  }
}

function fileMeta(file) {
  const ext = (file?.ext || '').toLowerCase();
  if (ext === 'mp4' || ext === 'm4v' || ext === 'webm') {
    return { label: ext === 'mp4' ? 'MP4' : ext.toUpperCase(), Icon: Film };
  }
  if (ext === 'mp3' || ext === 'm4a') {
    return { label: ext === 'mp3' ? 'MP3' : ext.toUpperCase(), Icon: Music };
  }
  if (ext === 'srt') {
    return { label: 'SRT', Icon: FileText };
  }
  return { label: ext ? ext.toUpperCase() : 'FILE', Icon: File };
}

const INITIAL_RELOAD_KEY = 0;

export default function DownloadedFilesPanel({ refreshToken = 0 }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(INITIAL_RELOAD_KEY);
  const [openingName, setOpeningName] = useState(null);
  const [openError, setOpenError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    listDownloads()
      .then((data) => {
        if (active) {
          setFiles(Array.isArray(data) ? data : []);
        }
      })
      .catch((err) => {
        if (active) {
          setError({
            message: err?.message || 'Gagal memuat daftar file terunduh.',
            hint: err?.hint || null,
          });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [reloadKey, refreshToken]);

  const handleRefresh = () => {
    setOpenError(null);
    setReloadKey((value) => value + 1);
  };

  const handleOpen = async (filename) => {
    setOpeningName(filename);
    setOpenError(null);
    try {
      await openDownloadedFile(filename);
    } catch (err) {
      setOpenError({
        message: err?.message || 'File tidak dapat dibuka.',
        hint: err?.hint || null,
      });
    } finally {
      setOpeningName(null);
    }
  };

  return (
    <section
      id="downloaded-files"
      aria-label="File terunduh"
      className="animate-fade-in-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm shadow-slate-900/[0.03] sm:p-6 dark:border-slate-800 dark:bg-[#11161d] dark:shadow-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-slate-100">
            File Terunduh
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Hasil unduhan tersimpan di folder UnduhMedia. Ketuk file untuk membukanya di aplikasi
            pemutar atau pembaca bawaan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat ulang</span>
        </button>
      </div>

      {openError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200"
        >
          <p className="font-semibold">{openError.message}</p>
          {openError.hint && <p className="mt-0.5">{openError.hint}</p>}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-4 text-xs text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold">{error.message}</p>
              {error.hint && <p className="mt-0.5">{error.hint}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="mt-3 inline-flex h-11 items-center justify-center rounded-lg border border-rose-300 bg-white px-4 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/40 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
          >
            Coba lagi
          </button>
        </div>
      )}

      {loading && (
        <ul className="mt-4 space-y-2.5" aria-busy="true" aria-label="Memuat daftar file">
          {[0, 1, 2].map((item) => (
            <li
              key={item}
              className="flex animate-pulse items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3.5 dark:border-slate-800 dark:bg-slate-900/50"
            >
              <span className="h-10 w-10 shrink-0 rounded-lg bg-slate-200 dark:bg-slate-800" />
              <span className="min-w-0 flex-1 space-y-2">
                <span className="block h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                <span className="block h-2.5 w-1/3 rounded bg-slate-200/80 dark:bg-slate-800/80" />
              </span>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error && files.length === 0 && (
        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <FolderOpen className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            Belum ada file terunduh
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Video, audio, dan subtitle yang selesai diunduh akan muncul di sini.
          </p>
        </div>
      )}

      {!loading && !error && files.length > 0 && (
        <ul className="mt-4 space-y-2.5">
          {files.map((file) => {
            const { label, Icon } = fileMeta(file);
            const isOpening = openingName === file.filename;
            return (
              <li key={file.filename}>
                <button
                  type="button"
                  onClick={() => handleOpen(file.filename)}
                  disabled={Boolean(openingName)}
                  aria-label={`Buka ${file.filename}`}
                  className="group flex min-h-[64px] w-full items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-100/80 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700 dark:hover:bg-slate-900"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                    <Icon className="h-5 w-5" />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {file.filename}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">{formatSize(file.size)}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                        •
                      </span>
                      <span>{formatModified(file.modifiedAt)}</span>
                    </span>
                  </span>

                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                      {isOpening ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Membuka…</span>
                        </>
                      ) : (
                        <span>Buka</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
