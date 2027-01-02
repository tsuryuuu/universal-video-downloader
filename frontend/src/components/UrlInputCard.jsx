import { useState } from 'react';
import { Clipboard } from '@capacitor/clipboard';
import { Capacitor } from '@capacitor/core';
import { ArrowRight, ClipboardPaste, Loader2, X } from 'lucide-react';
import PlatformIcon from './PlatformIcon.jsx';
import { SUPPORTED_PLATFORMS } from '../utils/platform.js';

export default function UrlInputCard({
  url,
  detectedPlatform,
  loading,
  onUrlChange,
  onSubmit,
  onClear,
  onPasteNotice,
}) {
  const [pasteBusy, setPasteBusy] = useState(false);

  const handlePaste = async () => {
    setPasteBusy(true);
    try {
      let text;
      if (Capacitor.isNativePlatform()) {
        ({ value: text } = await Clipboard.read());
      } else if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        text = await navigator.clipboard.readText();
      } else {
        onPasteNotice?.('Browser tidak mengizinkan akses clipboard otomatis. Gunakan Ctrl+V atau tempel manual.');
        return;
      }
      if (text && text.trim()) {
        onUrlChange(text.trim());
        onPasteNotice?.(null);
      } else {
        onPasteNotice?.('Clipboard masih kosong. Salin tautan video terlebih dahulu.');
      }
    } catch {
      onPasteNotice?.('Izin clipboard ditolak. Silakan tempel tautan secara manual dengan Ctrl+V.');
    } finally {
      setPasteBusy(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <section
      aria-label="Formulir tautan video"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm shadow-slate-900/[0.03] sm:p-6 dark:border-slate-800 dark:bg-[#11161d] dark:shadow-none"
    >
      <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="media-url-input"
              className="text-sm font-semibold text-slate-800 dark:text-slate-200"
            >
              Tempel Tautan Video atau Audio
            </label>
            {detectedPlatform && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${detectedPlatform.badgeClass}`}
              >
                <PlatformIcon platform={detectedPlatform.id} className="h-3.5 w-3.5" />
                Terdeteksi: {detectedPlatform.shortLabel}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
            <div className="relative flex min-w-0 flex-1 items-center">
              <span
                className="pointer-events-none absolute left-3.5 flex items-center justify-center text-slate-400 dark:text-slate-500"
                aria-hidden="true"
              >
                <PlatformIcon
                  platform={detectedPlatform?.id || null}
                  className="h-5 w-5 transition-transform duration-150"
                />
              </span>

              <input
                id="media-url-input"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={url}
                onChange={(e) => onUrlChange(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... atau tautan Reels/TikTok/FB/X"
                className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-11 pr-24 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-3 focus:ring-blue-500/15 sm:h-13 sm:text-[15px] dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-900 dark:focus:ring-blue-500/20"
                disabled={loading}
              />

              <div className="absolute right-2 flex items-center gap-1">
                {url ? (
                  <button
                    id="clear-url-btn"
                    type="button"
                    onClick={onClear}
                    disabled={loading}
                    className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                    title="Bersihkan tautan"
                    aria-label="Bersihkan tautan"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Bersihkan</span>
                  </button>
                ) : (
                  <button
                    id="paste-url-btn"
                    type="button"
                    onClick={handlePaste}
                    disabled={loading || pasteBusy}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    title="Tempel tautan dari clipboard"
                    aria-label="Tempel tautan dari clipboard"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>Tempel</span>
                  </button>
                )}
              </div>
            </div>

            <button
              id="fetch-info-btn"
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 focus:outline-none focus:ring-3 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none sm:h-13 sm:px-6 dark:bg-blue-500 dark:hover:bg-blue-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <span>Ambil Video</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">Didukung:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {SUPPORTED_PLATFORMS.map((platform) => {
              const active = detectedPlatform?.id === platform.id;
              return (
                <span
                  key={platform.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 transition-colors ${
                    active
                      ? platform.badgeClass
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400'
                  }`}
                >
                  <PlatformIcon platform={platform.id} className="h-3.5 w-3.5" />
                  <span>{platform.shortLabel}</span>
                </span>
              );
            })}
          </div>
        </div>
      </form>
    </section>
  );
}
