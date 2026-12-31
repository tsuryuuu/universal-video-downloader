import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Download, SlidersHorizontal } from 'lucide-react';
import Header from './components/Header.jsx';
import UrlInputCard from './components/UrlInputCard.jsx';
import LoadingSkeleton from './components/LoadingSkeleton.jsx';
import ErrorBanner from './components/ErrorBanner.jsx';
import PreviewCard from './components/PreviewCard.jsx';
import HistoryList from './components/HistoryList.jsx';
import ServerSettingsModal from './components/ServerSettingsModal.jsx';
import {
  addDownloadProgressListener,
  checkBackendHealth,
  fetchMediaInfo,
  getApiBaseUrl,
  isLocalEngineActive,
  isNativeApp,
  setApiBaseUrl,
  triggerStreamDownload,
} from './services/api.js';
import { detectPlatform, validateUrlClient } from './utils/platform.js';

const THEME_STORAGE_KEY = 'unduhmedia-theme';
const HISTORY_STORAGE_KEY = 'unduhmedia-history';
const MAX_HISTORY_ITEMS = 5;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [theme, setTheme] = useState(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [pasteNotice, setPasteNotice] = useState(null);
  const [mediaInfo, setMediaInfo] = useState(null);
  const [downloadingFormatId, setDownloadingFormatId] = useState(null);
  const [downloadProgress, setDownloadProgress] = useState(null);
  const [downloadSuccess, setDownloadSuccess] = useState(null);
  const [backendStatus, setBackendStatus] = useState(null);
  const [history, setHistory] = useState(loadHistory);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);

  const infoAbortRef = useRef(null);
  const localEngine = isLocalEngineActive();

  const detectedPlatform = useMemo(() => detectPlatform(url), [url]);

  useEffect(() => {
    if (localEngine) {
      setBackendStatus(null);
      return undefined;
    }
    const controller = new AbortController();
    setBackendStatus(null);
    checkBackendHealth(controller.signal)
      .then((status) => setBackendStatus(status))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setBackendStatus({ status: 'offline' });
      });
    return () => controller.abort();
  }, [serverUrl, localEngine]);

  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    addDownloadProgressListener((data) => {
      if (typeof data?.progress === 'number') {
        setDownloadProgress(data.progress);
      }
    }).then((remove) => {
      if (cancelled) {
        remove();
      } else {
        unsubscribe = remove;
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (infoAbortRef.current) {
        infoAbortRef.current.abort();
      }
    };
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Abaikan jika storage dibatasi
      }
      return next;
    });
  };

  const saveHistoryItem = useCallback((info) => {
    setHistory((prev) => {
      const entry = {
        url: info.webpage_url,
        title: info.title,
        platform: info.platform,
        platform_label: info.platform_label,
        uploader: info.uploader,
        duration: info.duration,
      };
      const updated = [entry, ...prev.filter((item) => item.url !== entry.url)].slice(
        0,
        MAX_HISTORY_ITEMS
      );
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Abaikan jika storage dibatasi
      }
      return updated;
    });
  }, []);

  const processUrl = useCallback(
    async (targetUrl) => {
      const cleaned = (targetUrl ?? url).trim();
      const validationMessage = validateUrlClient(cleaned);
      if (validationMessage) {
        setError({
          message: validationMessage,
          hint: 'Contoh tautan valid: https://www.youtube.com/watch?v=... atau tautan publik Instagram, Facebook, TikTok, dan X.',
        });
        setMediaInfo(null);
        return;
      }

      if (infoAbortRef.current) {
        infoAbortRef.current.abort();
      }
      const controller = new AbortController();
      infoAbortRef.current = controller;

      setLoading(true);
      setError(null);
      setPasteNotice(null);
      setDownloadSuccess(null);
      setMediaInfo(null);

      try {
        const data = await fetchMediaInfo(cleaned, controller.signal);
        setMediaInfo(data);
        saveHistoryItem(data);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError({
          message: err?.message || 'Gagal mengambil informasi video.',
          hint: err?.hint || 'Periksa kembali tautan Anda lalu coba beberapa saat lagi.',
        });
      } finally {
        if (infoAbortRef.current === controller) {
          infoAbortRef.current = null;
        }
        setLoading(false);
      }
    },
    [saveHistoryItem, url]
  );

  const handleClear = () => {
    if (infoAbortRef.current) {
      infoAbortRef.current.abort();
      infoAbortRef.current = null;
    }
    setUrl('');
    setLoading(false);
    setError(null);
    setPasteNotice(null);
    setMediaInfo(null);
    setDownloadSuccess(null);
    setDownloadingFormatId(null);
  };

  const handleDownload = async (fmt) => {
    if (!mediaInfo?.webpage_url) return;
    setDownloadingFormatId(fmt.format_id);
    setDownloadProgress(0);
    setError(null);
    setDownloadSuccess(null);

    const safeTitle = (mediaInfo.title || 'unduhmedia-video')
      .replace(/[<>:"/\\|?*]+/g, ' ')
      .trim()
      .slice(0, 72);
    const fallbackName = `${safeTitle || 'unduhmedia-video'}.${fmt.ext || 'mp4'}`;

    try {
      const result = await triggerStreamDownload(
        mediaInfo.webpage_url,
        fmt.format_id,
        fallbackName
      );
      setDownloadSuccess(result);
    } catch (err) {
      setError({
        message: err?.message || 'Gagal mengunduh file media.',
        hint: err?.hint || 'Pastikan koneksi stabil dan coba pilih kualitas lain.',
      });
    } finally {
      setDownloadingFormatId(null);
      setDownloadProgress(null);
    }
  };

  const handleSaveServerUrl = (nextUrl) => {
    const normalized = setApiBaseUrl(nextUrl);
    setServerUrl(normalized);
    setServerSettingsOpen(false);
    setMediaInfo(null);
    setError(null);
    setDownloadSuccess(null);
  };

  const handleSelectHistory = (historyUrl) => {
    setUrl(historyUrl);
    processUrl(historyUrl);
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Abaikan jika storage dibatasi
    }
  };

  return (
    <div id="top" className="flex min-h-screen flex-col">
      <Header
        theme={theme}
        onToggleTheme={handleToggleTheme}
        backendStatus={backendStatus}
        serverUrl={serverUrl}
        localEngine={localEngine}
        onOpenServerSettings={() => setServerSettingsOpen(true)}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-8 sm:px-6 sm:pt-12">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-50">
            Unduh Video &amp; Audio Media Sosial Tanpa Ribet
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-400">
            Tempel tautan dari YouTube, Instagram Reels, Facebook, TikTok, atau X (Twitter),
            pilih kualitas MP4 atau MP3, lalu unduh langsung ke perangkat Anda —
            {localEngine
              ? ' tanpa server, engine berjalan sepenuhnya di dalam aplikasi.'
              : ' langsung dari server pilihan Anda.'}
          </p>
        </div>

        <div className="mt-7 space-y-5 sm:mt-9">
          <UrlInputCard
            url={url}
            detectedPlatform={detectedPlatform}
            loading={loading}
            onUrlChange={(val) => {
              setUrl(val);
              if (error) setError(null);
              if (pasteNotice) setPasteNotice(null);
            }}
            onSubmit={() => processUrl(url)}
            onClear={handleClear}
            onPasteNotice={setPasteNotice}
          />

          {pasteNotice && (
            <p className="px-1 text-center text-xs font-medium text-amber-700 dark:text-amber-300">
              {pasteNotice}
            </p>
          )}

          {error && (
            <ErrorBanner
              error={error}
              onRetry={() => processUrl(url)}
              onDismiss={() => setError(null)}
            />
          )}

          {loading && <LoadingSkeleton />}

          {!loading && mediaInfo && (
            <PreviewCard
              media={mediaInfo}
              downloadingFormatId={downloadingFormatId}
              downloadProgress={downloadProgress}
              downloadSuccess={downloadSuccess}
              onDownload={handleDownload}
            />
          )}

          {!loading && !mediaInfo && (
            <>
              <section
                aria-label="Cara penggunaan"
                className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3 sm:gap-4"
              >
                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-4 dark:border-slate-800/90 dark:bg-[#11161d]/70">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <ClipboardCheck className="h-4 w-4" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    1. Tempel Tautan
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Salin URL video publik lalu tekan tombol Tempel. Platform akan dikenali otomatis.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-4 dark:border-slate-800/90 dark:bg-[#11161d]/70">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    2. Pilih Kualitas
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Tersedia pilihan resolusi video MP4 hingga 1080p/4K maupun audio MP3.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-white/80 p-4 dark:border-slate-800/90 dark:bg-[#11161d]/70">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <Download className="h-4 w-4" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    3. Unduh Langsung
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    File dialirkan langsung ke browser Anda menggunakan engine yt-dlp dan ffmpeg.
                  </p>
                </div>
              </section>

              <HistoryList
                items={history}
                onSelect={handleSelectHistory}
                onClear={handleClearHistory}
              />
            </>
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200/80 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-6 text-center text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
        <div className="mx-auto max-w-4xl space-y-1 px-4 sm:px-6">
          <p>
            Ditenagai engine open-source <code className="font-mono font-medium">yt-dlp</code> &amp;{' '}
            <code className="font-mono font-medium">ffmpeg</code> tanpa layanan pihak ketiga berbayar.
          </p>
          <p>
            Gunakan secara bijak hanya untuk konten publik atau konten yang Anda miliki izinnya.
          </p>
        </div>
      </footer>

      <ServerSettingsModal
        open={serverSettingsOpen}
        serverUrl={serverUrl}
        onSave={handleSaveServerUrl}
        onClose={() => setServerSettingsOpen(false)}
      />
    </div>
  );
}
