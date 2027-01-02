import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Download, FolderOpen, SlidersHorizontal } from 'lucide-react';
import Header from './components/Header.jsx';
import UrlInputCard from './components/UrlInputCard.jsx';
import LoadingSkeleton from './components/LoadingSkeleton.jsx';
import ErrorBanner from './components/ErrorBanner.jsx';
import PreviewCard from './components/PreviewCard.jsx';
import HistoryList from './components/HistoryList.jsx';
import ServerSettingsModal from './components/ServerSettingsModal.jsx';
import DownloadedFilesPanel from './components/DownloadedFilesPanel.jsx';
import DownloadQueuePanel from './components/DownloadQueuePanel.jsx';
import {
  addDownloadProgressListener,
  addShareListener,
  cancelActiveDownload,
  checkBackendHealth,
  consumePendingShare,
  downloadSubtitles,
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
  const [subtitleBusy, setSubtitleBusy] = useState(false);
  const [subtitleSuccess, setSubtitleSuccess] = useState(null);
  const [subtitleError, setSubtitleError] = useState(null);
  const [backendStatus, setBackendStatus] = useState(null);
  const [history, setHistory] = useState(loadHistory);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [activeView, setActiveView] = useState('download');
  const [filesRefreshToken, setFilesRefreshToken] = useState(0);
  const [queue, setQueue] = useState([]);

  const infoAbortRef = useRef(null);
  const processUrlRef = useRef(null);
  const queueRef = useRef([]);
  const queueRunningRef = useRef(false);
  const activeQueueIdRef = useRef(null);
  const queueIdRef = useRef(0);
  const singleBusyRef = useRef(false);
  const localEngine = isLocalEngineActive();
  const nativeApp = isNativeApp();
  const queueBusy = queue.some(
    (item) => item.status === 'waiting' || item.status === 'downloading'
  );

  const detectedPlatform = useMemo(() => detectPlatform(url), [url]);

  const updateQueue = useCallback((updater) => {
    const next =
      typeof updater === 'function' ? updater(queueRef.current) : updater;
    queueRef.current = next;
    setQueue(next);
  }, []);

  const pumpQueue = () => {
    if (queueRunningRef.current) return;
    queueRunningRef.current = true;
    (async () => {
      try {
        for (;;) {
          if (singleBusyRef.current) break;
          const next = queueRef.current.find((item) => item.status === 'waiting');
          if (!next) break;
          activeQueueIdRef.current = next.id;
          updateQueue((prev) =>
            prev.map((item) =>
              item.id === next.id
                ? {
                    ...item,
                    status: 'downloading',
                    progress: 0,
                    eta: null,
                    speedBytesPerSec: null,
                    downloadedBytes: null,
                    totalBytes: null,
                    message: null,
                  }
                : item
            )
          );
          try {
            const result = await triggerStreamDownload(
              next.url,
              next.formatId,
              next.filename
            );
            updateQueue((prev) =>
              prev.map((item) =>
                item.id === next.id
                  ? {
                      ...item,
                      status: 'success',
                      progress: 100,
                      eta: null,
                      speedBytesPerSec: null,
                      downloadedBytes: null,
                      totalBytes: null,
                      filename: result?.filename || item.filename,
                      location: result?.location || null,
                    }
                  : item
              )
            );
            setFilesRefreshToken((value) => value + 1);
          } catch (err) {
            const canceled = err?.code === 'CANCELED';
            updateQueue((prev) =>
              prev.map((item) =>
                item.id === next.id
                  ? {
                      ...item,
                      status: canceled ? 'canceled' : 'error',
                      progress: null,
                      eta: null,
                      speedBytesPerSec: null,
                      downloadedBytes: null,
                      totalBytes: null,
                      message: canceled
                        ? 'Unduhan dibatalkan.'
                        : err?.message || 'Gagal mengunduh file media.',
                    }
                  : item
              )
            );
          } finally {
            activeQueueIdRef.current = null;
          }
        }
      } finally {
        queueRunningRef.current = false;
        if (
          !singleBusyRef.current &&
          queueRef.current.some((item) => item.status === 'waiting')
        ) {
          pumpQueue();
        }
      }
    })();
  };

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
      if (typeof data?.progress !== 'number') return;
      const percent = Math.min(100, Math.max(0, data.progress));
      const eta =
        typeof data?.eta === 'number' && data.eta >= 0 ? data.eta : null;
      const speedBytesPerSec =
        typeof data?.speedBytesPerSec === 'number' &&
        Number.isFinite(data.speedBytesPerSec) &&
        data.speedBytesPerSec > 0
          ? data.speedBytesPerSec
          : null;
      const downloadedBytes =
        typeof data?.downloadedBytes === 'number' &&
        Number.isFinite(data.downloadedBytes) &&
        data.downloadedBytes >= 0
          ? data.downloadedBytes
          : null;
      const totalBytes =
        typeof data?.totalBytes === 'number' &&
        Number.isFinite(data.totalBytes) &&
        data.totalBytes > 0
          ? data.totalBytes
          : null;
      const progressMeta = {
        progress: percent,
        eta,
        speedBytesPerSec,
        downloadedBytes,
        totalBytes,
      };
      const activeId = activeQueueIdRef.current;
      if (activeId) {
        updateQueue((prev) => {
          const target = prev.find((item) => item.id === activeId);
          if (
            !target ||
            (target.progress === percent &&
              target.eta === eta &&
              target.speedBytesPerSec === speedBytesPerSec &&
              target.downloadedBytes === downloadedBytes &&
              target.totalBytes === totalBytes)
          ) {
            return prev;
          }
          return prev.map((item) =>
            item.id === activeId ? { ...item, ...progressMeta } : item
          );
        });
        return;
      }
      setDownloadProgress(progressMeta);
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
  }, [updateQueue]);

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
      setDownloadProgress(null);
      setSubtitleSuccess(null);
      setSubtitleError(null);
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
    setDownloadProgress(null);
    setSubtitleBusy(false);
    setSubtitleSuccess(null);
    setSubtitleError(null);
  };

  useEffect(() => {
    processUrlRef.current = processUrl;
  }, [processUrl]);

  const handleSharedUrl = useCallback((sharedUrl) => {
    const cleaned = typeof sharedUrl === 'string' ? sharedUrl.trim() : '';
    setActiveView('download');
    if (!cleaned) {
      setMediaInfo(null);
      setError({
        message: 'Teks yang dibagikan tidak memuat tautan yang didukung.',
        hint: 'Bagikan tautan dari YouTube, Instagram, TikTok, atau X ke UnduhMedia.',
      });
      return;
    }
    setUrl(cleaned);
    setError(null);
    processUrlRef.current?.(cleaned);
  }, []);

  useEffect(() => {
    if (!nativeApp) return undefined;
    let cancelled = false;
    let unsubscribe = () => {};

    consumePendingShare().then((pending) => {
      if (cancelled || !pending?.hasPending) return;
      handleSharedUrl(pending.url);
    });

    addShareListener((data) => {
      if (cancelled) return;
      consumePendingShare();
      handleSharedUrl(data?.url);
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
  }, [nativeApp, handleSharedUrl]);

  const handleDownload = async (fmt) => {
    if (!mediaInfo?.webpage_url || singleBusyRef.current) return;
    singleBusyRef.current = true;
    setDownloadingFormatId(fmt.format_id);
    setDownloadProgress({
      progress: 0,
      eta: null,
      speedBytesPerSec: null,
      downloadedBytes: null,
      totalBytes: null,
    });
    setError(null);
    setDownloadSuccess(null);
    setSubtitleSuccess(null);
    setSubtitleError(null);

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
      setFilesRefreshToken((value) => value + 1);
    } catch (err) {
      setError({
        message: err?.message || 'Gagal mengunduh file media.',
        hint: err?.hint || 'Pastikan koneksi stabil dan coba pilih kualitas lain.',
      });
    } finally {
      setDownloadingFormatId(null);
      setDownloadProgress(null);
      singleBusyRef.current = false;
      pumpQueue();
    }
  };

  const handleAddToQueue = (fmt) => {
    if (!mediaInfo?.webpage_url) return;
    const duplicate = queueRef.current.some(
      (item) =>
        item.url === mediaInfo.webpage_url &&
        item.formatId === fmt.format_id &&
        (item.status === 'waiting' || item.status === 'downloading')
    );
    if (duplicate) {
      setError({
        message: 'Format ini sudah ada di antrian.',
        hint: 'Pilih kualitas lain atau tunggu item tersebut selesai diproses.',
      });
      return;
    }

    const safeTitle =
      (mediaInfo.title || 'unduhmedia-video')
        .replace(/[<>:"/\\|?*]+/g, ' ')
        .trim()
        .slice(0, 72) || 'unduhmedia-video';
    const ext = fmt.ext || 'mp4';
    queueIdRef.current += 1;
    const item = {
      id: `queue-${Date.now()}-${queueIdRef.current}`,
      url: mediaInfo.webpage_url,
      title: mediaInfo.title || 'Media tanpa judul',
      quality: fmt.quality || fmt.format_id,
      formatId: fmt.format_id,
      ext,
      filename: `${safeTitle}.${ext}`,
      status: 'waiting',
      progress: null,
      eta: null,
      speedBytesPerSec: null,
      downloadedBytes: null,
      totalBytes: null,
      message: null,
    };
    updateQueue((prev) => [...prev, item]);
    setError(null);
    pumpQueue();
  };

  const handleCancelQueueItem = async (id) => {
    const item = queueRef.current.find((entry) => entry.id === id);
    if (!item) return;
    if (item.status === 'waiting') {
      updateQueue((prev) => prev.filter((entry) => entry.id !== id));
      return;
    }
    if (item.status === 'downloading') {
      await cancelActiveDownload();
    }
  };

  const handleRetryQueueItem = (id) => {
    updateQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'waiting',
              progress: null,
              eta: null,
              speedBytesPerSec: null,
              downloadedBytes: null,
              totalBytes: null,
              message: null,
            }
          : item
      )
    );
    pumpQueue();
  };

  const handleRemoveQueueItem = (id) => {
    updateQueue((prev) =>
      prev.filter((item) => item.id !== id || item.status === 'downloading')
    );
  };

  const handleClearFinishedQueue = () => {
    updateQueue((prev) =>
      prev.filter(
        (item) => item.status === 'waiting' || item.status === 'downloading'
      )
    );
  };

  const handleDownloadSubtitle = async (language) => {
    if (!mediaInfo?.webpage_url) return;
    setSubtitleBusy(true);
    setSubtitleSuccess(null);
    setSubtitleError(null);
    setError(null);
    setDownloadSuccess(null);

    const safeTitle = (mediaInfo.title || 'unduhmedia-video')
      .replace(/[<>:"/\\|?*]+/g, ' ')
      .trim()
      .slice(0, 72);
    const fallbackName = `${safeTitle || 'unduhmedia-video'}.srt`;

    try {
      const result = await downloadSubtitles(mediaInfo.webpage_url, fallbackName, language);
      setSubtitleSuccess(result);
      setFilesRefreshToken((value) => value + 1);
    } catch (err) {
      setSubtitleError({
        message: err?.message || 'Gagal mengunduh subtitle.',
        hint: err?.hint || 'Pastikan video memiliki subtitle lalu coba lagi.',
      });
    } finally {
      setSubtitleBusy(false);
    }
  };

  const handleSaveServerUrl = (nextUrl) => {
    const normalized = setApiBaseUrl(nextUrl);
    setServerUrl(normalized);
    setServerSettingsOpen(false);
    setMediaInfo(null);
    setError(null);
    setDownloadSuccess(null);
    setSubtitleSuccess(null);
    setSubtitleError(null);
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
        {nativeApp && (
          <div
            role="tablist"
            aria-label="Tampilan utama"
            className="mx-auto mb-7 grid max-w-md grid-cols-2 gap-1 rounded-xl border border-slate-200/90 bg-white p-1 shadow-sm shadow-slate-900/[0.03] dark:border-slate-800 dark:bg-[#11161d]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'download'}
              onClick={() => setActiveView('download')}
              className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                activeView === 'download'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Download className="h-4 w-4" />
              <span>Unduh Media</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'files'}
              onClick={() => setActiveView('files')}
              className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                activeView === 'files'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <FolderOpen className="h-4 w-4" />
              <span>File Terunduh</span>
            </button>
          </div>
        )}

        {!nativeApp || activeView === 'download' ? (
          <>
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
              localEngine={localEngine}
              queueBusy={queueBusy}
              downloadingFormatId={downloadingFormatId}
              downloadProgress={downloadProgress}
              downloadSuccess={downloadSuccess}
              subtitleBusy={subtitleBusy}
              subtitleSuccess={subtitleSuccess}
              subtitleError={subtitleError}
              onDownload={handleDownload}
              onAddToQueue={handleAddToQueue}
              onDownloadSubtitle={handleDownloadSubtitle}
            />
          )}

          {queue.length > 0 && (
            <DownloadQueuePanel
              items={queue}
              onCancel={handleCancelQueueItem}
              onRetry={handleRetryQueueItem}
              onRemove={handleRemoveQueueItem}
              onClearFinished={handleClearFinishedQueue}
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
          </>
        ) : (
          <DownloadedFilesPanel refreshToken={filesRefreshToken} />
        )}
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
