import { Clock, Trash2 } from 'lucide-react';
import PlatformIcon from './PlatformIcon.jsx';
import { formatDuration } from '../utils/platform.js';

export default function HistoryList({ items, onSelect, onClear }) {
  if (!items.length) return null;

  return (
    <section
      aria-label="Riwayat tautan terakhir"
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          Terakhir Diproses
        </h2>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Hapus riwayat
        </button>
      </div>

      <div className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#11161d]">
        {items.map((item) => (
          <button
            key={item.url}
            type="button"
            onClick={() => onSelect(item.url)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <PlatformIcon platform={item.platform} className="h-4 w-4" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {item.title}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {item.platform_label}
                {item.uploader ? ` • ${item.uploader}` : ''}
              </p>
            </div>

            {typeof item.duration === 'number' && (
              <span className="hidden shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-slate-500 sm:inline-flex dark:text-slate-400">
                <Clock className="h-3 w-3" />
                {formatDuration(item.duration)}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
