import { Download, Moon, Server, Sun } from 'lucide-react';
import { isNativeApp } from '../services/api.js';

export default function Header({
  theme,
  onToggleTheme,
  backendStatus,
  serverUrl,
  localEngine,
  onOpenServerSettings,
}) {
  const native = isNativeApp();
  const isReady = backendStatus?.status === 'ok';
  const isDegraded = backendStatus?.status === 'degraded';
  const isOffline = backendStatus?.status === 'offline';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-slate-50/85 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b0f14]/85">
      <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
        <a
          href="#top"
          className="flex min-w-0 items-center gap-2.5 text-slate-900 dark:text-slate-100"
          aria-label="Beranda UnduhMedia"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/20 dark:bg-blue-500">
            <Download className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </span>
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-base font-bold tracking-tight">
              UnduhMedia
            </span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block dark:text-slate-400">
              Video &amp; Audio Downloader
            </span>
          </div>
        </a>

        <div className="flex shrink-0 items-center gap-2">
          {localEngine && (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
              title="Engine yt-dlp & ffmpeg tertanam di dalam aplikasi — unduhan berjalan langsung di perangkat tanpa server"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Engine Lokal Aktif (Tanpa Server)</span>
            </div>
          )}
          {!localEngine && backendStatus && (
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                isReady
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : isDegraded
                    ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300'
                    : isOffline
                      ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
              title={
                isReady
                  ? `yt-dlp ${backendStatus.yt_dlp?.version || 'aktif'}${
                      backendStatus.ffmpeg?.available ? ' • ffmpeg siap' : ' • ffmpeg belum terpasang'
                    }`
                  : isOffline
                    ? 'Server backend belum dapat dijangkau'
                    : 'Memeriksa status engine server'
              }
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isReady
                    ? 'bg-emerald-500'
                    : isDegraded
                      ? 'bg-amber-500'
                      : isOffline
                        ? 'bg-rose-500'
                        : 'bg-slate-400'
                }`}
              />
              <span>
                {isReady
                  ? 'Server Siap'
                  : isDegraded
                    ? 'Engine Perlu Dicek'
                    : isOffline
                      ? 'Backend Offline'
                      : 'Memeriksa...'}
              </span>
            </div>
          )}

          {!native && (
            <button
              id="server-settings-btn"
              type="button"
              onClick={onOpenServerSettings}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Pengaturan server"
              title={serverUrl ? `Server: ${serverUrl}` : 'Pengaturan server'}
            >
              <Server className="h-[18px] w-[18px]" />
            </button>
          )}

          <button
            id="theme-toggle-btn"
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40 dark:border-slate-700/90 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
          >
            {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>
    </header>
  );
}
