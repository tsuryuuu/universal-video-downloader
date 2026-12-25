import { AlertCircle, RotateCcw } from 'lucide-react';

export default function ErrorBanner({ error, onRetry, onDismiss }) {
  if (!error) return null;

  return (
    <div
      role="alert"
      className="animate-fade-in-up rounded-2xl border border-rose-200 bg-rose-50/80 p-4 sm:p-5 dark:border-rose-500/30 dark:bg-rose-950/35"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
          <AlertCircle className="h-[18px] w-[18px]" />
        </span>

        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-100">
            {error.message}
          </h2>
          {error.hint && (
            <p className="text-xs leading-relaxed text-rose-800/90 sm:text-sm dark:text-rose-200/85">
              {error.hint}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Coba Lagi
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700/80 transition-colors hover:bg-rose-100/70 hover:text-rose-900 dark:text-rose-300/80 dark:hover:bg-rose-500/15"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
