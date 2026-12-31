import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  Music,
  User,
} from 'lucide-react';
import PlatformIcon from './PlatformIcon.jsx';
import {
  formatDuration,
  formatFileSize,
  formatViewCount,
  getPlatformMeta,
} from '../utils/platform.js';

export default function PreviewCard({
  media,
  downloadingFormatId,
  downloadProgress,
  downloadSuccess,
  onDownload,
}) {
  const [activeTab, setActiveTab] = useState('video');
  const [thumbError, setThumbError] = useState(false);

  const platformMeta = getPlatformMeta(media.platform);
  const durationLabel = formatDuration(media.duration);
  const viewLabel = formatViewCount(media.view_count);

  const videoFormats = useMemo(
    () => (media.formats || []).filter((item) => item.type === 'video'),
    [media.formats]
  );
  const audioFormats = useMemo(
    () => (media.formats || []).filter((item) => item.type === 'audio'),
    [media.formats]
  );

  const displayedFormats = activeTab === 'video' ? videoFormats : audioFormats;

  return (
    <section
      id="preview-card"
      aria-label="Pratinjau media dan pilihan kualitas unduhan"
      className="animate-fade-in-up rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm shadow-slate-900/[0.03] sm:p-6 dark:border-slate-800 dark:bg-[#11161d] dark:shadow-none"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:gap-6">
        {/* Kolom Kiri: Thumbnail & Metadata Utama */}
        <div className="md:col-span-5">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
            {media.thumbnail && !thumbError ? (
              <img
                src={media.thumbnail}
                alt={`Thumbnail ${media.title}`}
                onError={() => setThumbError(true)}
                className="h-full w-full object-cover"
                loading="eager"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400 dark:text-slate-500">
                <Film className="h-9 w-9" />
                <span className="text-xs font-medium">Pratinjau tidak tersedia</span>
              </div>
            )}

            {durationLabel && (
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-white backdrop-blur-sm">
                <Clock className="h-3 w-3" />
                {durationLabel}
              </span>
            )}
          </div>

          <div className="mt-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  platformMeta?.badgeClass ||
                  'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <PlatformIcon platform={media.platform} className="h-3.5 w-3.5" />
                {media.platform_label}
              </span>

              {media.webpage_url && (
                <a
                  href={media.webpage_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                >
                  <span>Buka asli</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <h2 className="text-base font-bold leading-snug text-slate-900 sm:text-lg dark:text-slate-100">
              {media.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{media.uploader}</span>
              </span>

              {viewLabel && (
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>{viewLabel}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Kolom Kanan: Tabs & Daftar Kualitas */}
        <div className="flex flex-col md:col-span-7">
          <div
            role="tablist"
            aria-label="Pilih tipe file"
            className="flex gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
          >
            <button
              id="tab-video"
              type="button"
              role="tab"
              aria-selected={activeTab === 'video'}
              onClick={() => setActiveTab('video')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === 'video'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Film className="h-4 w-4" />
              <span>Video (MP4)</span>
              <span
                className={`ml-0.5 rounded px-1.5 py-0.2 text-[11px] font-mono ${
                  activeTab === 'video'
                    ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {videoFormats.length}
              </span>
            </button>

            <button
              id="tab-audio"
              type="button"
              role="tab"
              aria-selected={activeTab === 'audio'}
              onClick={() => setActiveTab('audio')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === 'audio'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Music className="h-4 w-4" />
              <span>Audio (MP3)</span>
              <span
                className={`ml-0.5 rounded px-1.5 py-0.2 text-[11px] font-mono ${
                  activeTab === 'audio'
                    ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {audioFormats.length}
              </span>
            </button>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {displayedFormats.map((fmt) => {
              const isDownloading = downloadingFormatId === fmt.format_id;
              const isUnavailable = fmt.available === false;
              const isOtherDownloading = Boolean(downloadingFormatId) && !isDownloading;
              const activeProgress =
                isDownloading && typeof downloadProgress === 'number'
                  ? Math.min(100, Math.max(2, Math.round(downloadProgress)))
                  : null;

              return (
                <div
                  key={fmt.format_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {fmt.quality}
                      </span>
                      <span className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {fmt.ext}
                      </span>
                      {fmt.recommended && (
                        <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                          Rekomendasi
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{fmt.note}</span>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <span className="font-mono tabular-nums">{formatFileSize(fmt.filesize)}</span>
                      {fmt.fps >= 50 && (
                        <>
                          <span className="text-slate-300 dark:text-slate-700">•</span>
                          <span className="font-mono tabular-nums">{fmt.fps} fps</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isDownloading || isOtherDownloading || isUnavailable}
                    onClick={() => onDownload(fmt)}
                    className={`inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/30 sm:h-9 sm:w-auto ${
                      fmt.recommended
                        ? 'bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400'
                        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>
                          {activeProgress !== null ? `Mengunduh ${activeProgress}%` : 'Mengunduh...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        <span>{isUnavailable ? 'Perlu FFmpeg' : 'Unduh'}</span>
                      </>
                    )}
                  </button>

                  {isDownloading && activeProgress !== null && (
                    <div className="w-full">
                      <div
                        role="progressbar"
                        aria-valuenow={activeProgress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                      >
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                          style={{ width: `${activeProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {downloadSuccess && (
            <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="min-w-0 truncate">
                {typeof downloadSuccess === 'object' && downloadSuccess.location
                  ? `Tersimpan di ${downloadSuccess.location}: `
                  : 'Unduhan dimulai: '}
                <strong>
                  {typeof downloadSuccess === 'object'
                    ? downloadSuccess.filename
                    : downloadSuccess}
                </strong>
              </span>
            </div>
          )}

          {!media.ffmpeg_available && (
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
              Catatan: <code className="font-mono">ffmpeg</code> belum terdeteksi di server, sehingga
              konversi MP3 dan penggabungan resolusi HD terpisah sementara dinonaktifkan.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
