import {
  CheckCircle2,
  ListVideo,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { formatBytes, formatEta, formatSpeed } from '../utils/platform.js';

const STATUS_META = {
  waiting: {
    label: 'Menunggu',
    badgeClass:
      'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  downloading: {
    label: 'Mengunduh',
    badgeClass:
      'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  },
  success: {
    label: 'Selesai',
    badgeClass:
      'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  error: {
    label: 'Gagal',
    badgeClass:
      'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  },
  canceled: {
    label: 'Dibatalkan',
    badgeClass:
      'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  },
};

const ACTION_BUTTON_CLASS =
  'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';

export default function DownloadQueuePanel({
  items,
  onCancel,
  onRetry,
  onRemove,
  onClearFinished,
}) {
  if (!items.length) {
    return null;
  }

  const activeCount = items.filter(
    (item) => item.status === 'waiting' || item.status === 'downloading'
  ).length;
  const finishedCount = items.length - activeCount;

  return (
    <section
      aria-label="Antrian unduhan"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm shadow-slate-900/[0.03] sm:p-5 dark:border-slate-800 dark:bg-[#11161d] dark:shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            <ListVideo className="h-4 w-4" />
          </span>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Antrian Unduhan
          </h2>
          <span
            role="status"
            aria-live="polite"
            className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            {activeCount > 0 ? `${activeCount} tersisa` : `${items.length} item`}
          </span>
        </div>

        {finishedCount > 0 && (
          <button
            type="button"
            onClick={onClearFinished}
            className={ACTION_BUTTON_CLASS}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Bersihkan selesai</span>
          </button>
        )}
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Unduhan diproses berurutan. Batalkan yang sedang berjalan atau coba lagi
        yang gagal — file parsial akan dilanjutkan.
      </p>

      <ul role="list" className="mt-3 space-y-2">
        {items.map((item) => {
          const status = STATUS_META[item.status] || STATUS_META.waiting;
          const percent =
            typeof item.progress === 'number'
              ? Math.min(100, Math.max(0, Math.round(item.progress)))
              : null;
          const etaLabel = formatEta(item.eta);
          const speedLabel = formatSpeed(item.speedBytesPerSec);
          const downloadedLabel = formatBytes(item.downloadedBytes);
          const totalLabel = formatBytes(item.totalBytes);
          const bytesLabel = downloadedLabel
            ? totalLabel
              ? `${downloadedLabel} / ${totalLabel}`
              : downloadedLabel
            : null;
          const isDownloading = item.status === 'downloading';
          const canRetry = item.status === 'error' || item.status === 'canceled';
          const canRemove = item.status !== 'downloading';

          return (
            <li
              key={item.id}
              className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900/50"
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${status.badgeClass}`}
                    >
                      {isDownloading && (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      {item.status === 'success' && (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {item.status === 'error' && (
                        <XCircle className="h-3 w-3" />
                      )}
                      {item.status === 'canceled' && <X className="h-3 w-3" />}
                      {status.label}
                    </span>
                  </div>

                  <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                    {item.quality} • {String(item.ext || 'mp4').toUpperCase()}
                    {item.status === 'success' && item.filename
                      ? ` • ${item.filename}`
                      : ''}
                  </p>

                  {item.message && (
                    <p
                      role={item.status === 'error' ? 'alert' : undefined}
                      className={`mt-1 break-words text-xs ${
                        item.status === 'error'
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.message}
                    </p>
                  )}

                  {isDownloading && (
                    <div className="mt-2">
                      <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent ?? 0}
                        aria-label={`Progres unduhan ${item.title}`}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                      >
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                          style={{ width: `${percent ?? 0}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                          <span className="font-semibold">
                            {percent !== null ? `${percent}%` : 'Menyiapkan…'}
                          </span>
                          {speedLabel && <span>{speedLabel}</span>}
                          {bytesLabel && <span>{bytesLabel}</span>}
                        </span>
                        <span className="font-mono tabular-nums">
                          {etaLabel
                            ? `Sisa waktu ${etaLabel}`
                            : 'Menghitung sisa waktu…'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {item.status === 'waiting' && (
                    <button
                      type="button"
                      onClick={() => onCancel(item.id)}
                      aria-label={`Hapus ${item.title} dari antrian`}
                      className={ACTION_BUTTON_CLASS}
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Hapus</span>
                    </button>
                  )}

                  {isDownloading && (
                    <button
                      type="button"
                      onClick={() => onCancel(item.id)}
                      aria-label={`Batalkan unduhan ${item.title}`}
                      className={ACTION_BUTTON_CLASS}
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Batalkan</span>
                    </button>
                  )}

                  {canRetry && (
                    <button
                      type="button"
                      onClick={() => onRetry(item.id)}
                      aria-label={`Coba lagi ${item.title}`}
                      className={ACTION_BUTTON_CLASS}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Coba lagi</span>
                    </button>
                  )}

                  {canRemove && item.status !== 'waiting' && (
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      aria-label={`Hapus ${item.title} dari daftar antrian`}
                      className={ACTION_BUTTON_CLASS}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
