import { useMemo, useState } from 'react';
import {
  Captions,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Film,
  ListPlus,
  Loader2,
  Music,
  User,
} from 'lucide-react';
import PlatformIcon from './PlatformIcon.jsx';
import {
  formatBytes,
  formatDuration,
  formatEta,
  formatFileSize,
  formatSpeed,
  formatViewCount,
  getPlatformMeta,
} from '../utils/platform.js';

export default function PreviewCard({
  media,
  localEngine,
  queueBusy = false,
  downloadingFormatId,
  downloadProgress,
  downloadSuccess,
  subtitleBusy,
  subtitleSuccess,
  subtitleError,
  onDownload,
  onAddToQueue,
  onDownloadSubtitle,
}) {
  const [activeTab, setActiveTab] = useState('video');
  const [thumbError, setThumbError] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('');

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
  const subtitleOptions = useMemo(() => media.subtitles || [], [media.subtitles]);

  const displayedFormats = activeTab === 'video' ? videoFormats : audioFormats;
  const selectedSubtitleCode = selectedLanguage || subtitleOptions[0]?.code || '';
  const mediaBusy = Boolean(downloadingFormatId) || subtitleBusy;
  const progressPercent =
    typeof downloadProgress?.progress === 'number' ? downloadProgress.progress : null;
  const progressEta = formatEta(downloadProgress?.eta);
  const progressSpeed = formatSpeed(downloadProgress?.speedBytesPerSec);
  const downloadedLabel = formatBytes(downloadProgress?.downloadedBytes);
  const totalLabel = formatBytes(downloadProgress?.totalBytes);
  const bytesLabel = downloadedLabel
    ? totalLabel
      ? `${downloadedLabel} / ${totalLabel}`
      : downloadedLabel
    : null;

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
            className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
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

            {localEngine && (
              <button
                id="tab-subtitle"
                type="button"
                role="tab"
                aria-selected={activeTab === 'subtitle'}
                onClick={() => setActiveTab('subtitle')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  activeTab === 'subtitle'
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Captions className="h-4 w-4" />
                <span>Subtitle (SRT)</span>
                <span
                  className={`ml-0.5 rounded px-1.5 py-0.2 text-[11px] font-mono ${
                    activeTab === 'subtitle'
                      ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                      : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {subtitleOptions.length}
                </span>
              </button>
            )}
          </div>

          {activeTab === 'subtitle' && localEngine && (
            <div className="mt-3.5 space-y-3">
              {subtitleOptions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-4 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
                  Video ini tidak menyediakan subtitle. Coba tautan lain yang memiliki teks
                  subtitle atau auto-caption.
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <label
                      htmlFor="subtitle-language"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Bahasa subtitle
                    </label>
                    <select
                      id="subtitle-language"
                      value={selectedSubtitleCode}
                      onChange={(e) => setSelectedLanguage(e.target.value)}
                      disabled={subtitleBusy}
                      className="mt-2 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {subtitleOptions.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label} — {option.auto ? 'Otomatis' : 'Manual'}
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Disimpan sebagai file teks <span className="font-mono">.srt</span> di
                      Download/UnduhMedia tanpa mengunduh video atau audio.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={mediaBusy || !selectedSubtitleCode}
                    onClick={() => onDownloadSubtitle(selectedSubtitleCode)}
                    className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-all hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto dark:bg-blue-500 dark:hover:bg-blue-400"
                  >
                    {subtitleBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Mengunduh subtitle…</span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh Subtitle (.srt)</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {subtitleSuccess && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0">
                    Subtitle tersimpan di {subtitleSuccess.location || 'Download/UnduhMedia'}:{' '}
                    <strong className="break-words">
                      {(subtitleSuccess.files?.length
                        ? subtitleSuccess.files.map((file) => file.filename)
                        : [subtitleSuccess.filename]
                      )
                        .filter(Boolean)
                        .join(', ') || 'file .srt'}
                    </strong>
                  </span>
                </div>
              )}

              {subtitleError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200"
                >
                  <p className="font-semibold">{subtitleError.message}</p>
                  {subtitleError.hint && (
                    <p className="mt-0.5 text-rose-700/90 dark:text-rose-200/80">
                      {subtitleError.hint}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab !== 'subtitle' && (
            <div className="mt-3.5 space-y-2.5">
              {displayedFormats.map((fmt) => {
                const isDownloading = downloadingFormatId === fmt.format_id;
                const isUnavailable = fmt.available === false;
                const isOtherDownloading = mediaBusy && !isDownloading;
                const activeProgress =
                  isDownloading && progressPercent !== null
                    ? Math.min(100, Math.max(2, Math.round(progressPercent)))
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

                    <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                      <button
                        type="button"
                        disabled={
                          isDownloading || isOtherDownloading || isUnavailable || queueBusy
                        }
                        title={
                          queueBusy
                            ? 'Selesaikan atau batalkan antrian terlebih dahulu'
                            : undefined
                        }
                        onClick={() => onDownload(fmt)}
                        className={`inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/30 sm:w-auto ${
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

                      {onAddToQueue && (
                        <button
                          type="button"
                          disabled={mediaBusy || isUnavailable}
                          onClick={() => onAddToQueue(fmt)}
                          aria-label={`Tambahkan ${fmt.quality} ke antrian unduhan`}
                          className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-all hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                        >
                          <ListPlus className="h-3.5 w-3.5" />
                          <span>Antrikan</span>
                        </button>
                      )}
                    </div>

                    {isDownloading && (
                      <div className="w-full">
                        <div
                          role="progressbar"
                          aria-valuenow={activeProgress ?? 0}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label="Progres unduhan"
                          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                        >
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                            style={{ width: `${activeProgress ?? 0}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                            <span className="font-semibold">
                              {activeProgress !== null ? `${activeProgress}%` : 'Menyiapkan…'}
                            </span>
                            {progressSpeed && <span>{progressSpeed}</span>}
                            {bytesLabel && <span>{bytesLabel}</span>}
                          </span>
                          <span className="font-mono tabular-nums">
                            {progressEta ? `Sisa waktu ${progressEta}` : 'Menghitung sisa waktu…'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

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
