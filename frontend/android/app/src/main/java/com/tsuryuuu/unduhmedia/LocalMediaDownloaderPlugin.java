package com.tsuryuuu.unduhmedia;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

/**
 * Plugin Capacitor yang menanamkan engine yt-dlp + ffmpeg (youtubedl-android)
 * langsung di dalam APK sehingga aplikasi dapat mengunduh media tanpa server.
 */
@CapacitorPlugin(name = "LocalMediaDownloader")
public class LocalMediaDownloaderPlugin extends Plugin {

    private static final String TAG = "LocalMediaDownloader";

    private static final Object[][] VIDEO_TIERS = {
        {2160, "2160p (4K)"},
        {1440, "1440p (2K)"},
        {1080, "1080p (Full HD)"},
        {720, "720p (HD)"},
        {480, "480p (SD)"},
        {360, "360p"},
        {240, "240p"},
    };

    private static final Object[][] AUDIO_MP3_TIERS = {
        {320, "320 kbps"},
        {192, "192 kbps"},
        {128, "128 kbps"},
    };

    private static final String[] AUDIO_MP3_NOTES = {
        "Kualitas Terbaik",
        "Kualitas Standar",
        "Hemat Ukuran",
    };

    private static final Pattern SHARED_URL_PATTERN = Pattern.compile("https?://[^\\s<>\"']+", Pattern.CASE_INSENSITIVE);
    private static final Object SHARE_MONITOR = new Object();
    private static volatile LocalMediaDownloaderPlugin activeInstance;
    private static volatile LocalMediaDownloaderPlugin activeDownloadOwner;
    private static String pendingSharedText;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean engineReady = new AtomicBoolean(false);
    private final Object engineLock = new Object();
    private volatile String activeDownloadProcessId;
    private volatile boolean downloadCanceled = false;
    private volatile boolean downloadTaskActive = false;

    @Override
    public void load() {
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        unload();
        super.handleOnDestroy();
    }

    void unload() {
        if (activeInstance == this) {
            activeInstance = null;
        }
    }

    /** Mengantrikan teks share untuk diambil frontend saat cold start. */
    static void queueSharedText(String text) {
        synchronized (SHARE_MONITOR) {
            pendingSharedText = text;
        }
    }

    /** Mengirim teks share ke aplikasi yang sudah berjalan (warm start). */
    static void dispatchSharedText(String text) {
        LocalMediaDownloaderPlugin instance = activeInstance;
        String url = extractSharedUrl(text);
        queueSharedText(text);
        if (instance == null) {
            return;
        }
        JSObject data = new JSObject();
        data.put("url", url == null ? JSONObject.NULL : url);
        instance.notifyListeners("shareReceived", data);
    }

    static String extractSharedUrl(String text) {
        if (text == null) {
            return null;
        }
        Matcher matcher = SHARED_URL_PATTERN.matcher(text);
        while (matcher.find()) {
            String candidate = matcher.group();
            while (!candidate.isEmpty() && ".,;:!?)]}'\"".indexOf(candidate.charAt(candidate.length() - 1)) >= 0) {
                candidate = candidate.substring(0, candidate.length() - 1);
            }
            if (candidate.isEmpty()) {
                continue;
            }
            Uri uri = Uri.parse(candidate);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme != null
                && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))
                && host != null
                && !host.isEmpty()) {
                return candidate;
            }
        }
        return null;
    }

    @PluginMethod
    public void consumePendingShare(PluginCall call) {
        String text;
        synchronized (SHARE_MONITOR) {
            text = pendingSharedText;
            pendingSharedText = null;
        }
        JSObject result = new JSObject();
        if (text == null) {
            result.put("hasPending", false);
            result.put("url", JSONObject.NULL);
        } else {
            String url = extractSharedUrl(text);
            result.put("hasPending", true);
            result.put("url", url == null ? JSONObject.NULL : url);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void listDownloads(PluginCall call) {
        try {
            File dir = DownloadedFileStore.getDownloadDirIfExists(getContext());
            JSONArray entries = new JSONArray();
            if (dir != null) {
                File[] children = dir.listFiles();
                if (children == null) {
                    Log.w(TAG, "Gagal membaca isi folder unduhan: " + dir.getAbsolutePath());
                } else {
                    List<File> files = new ArrayList<>();
                    for (File child : children) {
                        if (child.isFile() && !isPartialDownloadName(child.getName())) {
                            files.add(child);
                        }
                    }
                    files.sort((a, b) -> {
                        int byDate = Long.compare(b.lastModified(), a.lastModified());
                        return byDate != 0 ? byDate : a.getName().compareToIgnoreCase(b.getName());
                    });
                    for (File file : files) {
                        String filename = file.getName();
                        String ext = DownloadedFileStore.extensionOf(filename);
                        JSONObject entry = new JSONObject();
                        entry.put("filename", filename);
                        entry.put("size", file.length());
                        entry.put("modifiedAt", file.lastModified());
                        entry.put("ext", ext);
                        entry.put("mimeType", DownloadedFileStore.mimeTypeFor(ext, filename));
                        entries.put(entry);
                    }
                }
            }
            JSObject result = new JSObject();
            result.put("files", entries);
            result.put("dir", "Download/UnduhMedia");
            call.resolve(result);
        } catch (Exception e) {
            Log.w(TAG, "Gagal membaca daftar file unduhan.", e);
            call.reject("Gagal membaca daftar file unduhan.");
        }
    }

    @PluginMethod
    public void openDownloadedFile(PluginCall call) {
        final String filename = call.getString("filename");
        try {
            File file = DownloadedFileStore.resolveDownloadFile(getContext(), filename);
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Tidak dapat membuka file saat ini.");
                return;
            }
            String ext = DownloadedFileStore.extensionOf(file.getName());
            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, DownloadedFileStore.mimeTypeFor(ext, file.getName()));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
                activity.startActivity(intent);
            } catch (ActivityNotFoundException e) {
                call.reject("Tidak ada aplikasi yang dapat membuka file ini.");
                return;
            }
            JSObject result = new JSObject();
            result.put("filename", file.getName());
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            String message = e.getMessage();
            call.reject(message == null || message.trim().isEmpty() ? "Gagal membuka file." : message);
        }
    }

    private static boolean isPartialDownloadName(String name) {
        String lower = name.toLowerCase();
        return lower.endsWith(".part") || lower.endsWith(".ytdl") || lower.endsWith(".temp");
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        boolean canceled = cancelActive();
        JSObject result = new JSObject();
        result.put("canceled", canceled);
        call.resolve(result);
    }

    static boolean requestCancelActiveDownload() {
        LocalMediaDownloaderPlugin owner = activeDownloadOwner;
        return owner != null && owner.cancelActive();
    }

    private boolean cancelActive() {
        String processId = activeDownloadProcessId;
        boolean canceled = false;
        if (processId != null) {
            try {
                canceled = YoutubeDL.getInstance().destroyProcessById(processId);
            } catch (Exception e) {
                Log.w(TAG, "Gagal membatalkan proses unduhan aktif.", e);
            }
            if (canceled) {
                downloadCanceled = true;
            }
        } else if (downloadTaskActive) {
            downloadCanceled = true;
            canceled = true;
        }
        return canceled;
    }

    private void ensureEngineInitialized() throws Exception {
        synchronized (engineLock) {
            if (engineReady.get()) {
                return;
            }
            Context context = getContext().getApplicationContext();
            FFmpeg.getInstance().init(context);
            YoutubeDL.getInstance().init(context);
            try {
                YoutubeDL.getInstance().updateYoutubeDL(context, YoutubeDL.UpdateChannel._NIGHTLY);
            } catch (Exception ignored) {
                // Gagal memperbarui yt-dlp (mis. offline) tidak boleh menggagalkan engine.
            }
            engineReady.set(true);
        }
    }

    private static void applyBypassOptions(YoutubeDLRequest request) {
        request.addOption("--rm-cache-dir");
        request.addOption("--force-ipv4");
        request.addOption("--no-check-certificates");
        request.addOption("--no-warnings");
        request.addOption("--geo-bypass");
    }

    private static boolean isYoutubeUrl(String url) {
        String lower = url == null ? "" : url.toLowerCase();
        return lower.contains("youtube.com") || lower.contains("youtu.be");
    }

    private static boolean isHttp403(Throwable error) {
        for (Throwable current = error; current != null; current = current.getCause()) {
            String message = current.getMessage();
            if (message != null && (message.contains("HTTP Error 403") || message.contains("403: Forbidden"))) {
                return true;
            }
        }
        return false;
    }

    @PluginMethod
    public void getVideoInfo(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL tidak boleh kosong.");
            return;
        }
        final String cleanUrl = url.trim();
        executor.execute(() -> {
            try {
                ensureEngineInitialized();
                YoutubeDLRequest infoRequest = new YoutubeDLRequest(cleanUrl);
                infoRequest.addOption("--dump-single-json");
                infoRequest.addOption("--no-playlist");
                applyBypassOptions(infoRequest);
                YoutubeDLResponse infoResponse = YoutubeDL.getInstance().execute(infoRequest);
                Map<String, Object> info = jsonToMap(new JSONObject(infoResponse.getOut()));
                JSONObject payload = buildInfoPayload(info, cleanUrl);
                call.resolve(JSObject.fromJSONObject(payload));
            } catch (Exception e) {
                call.reject(classifyError(e));
            }
        });
    }

    @PluginMethod
    public void downloadMedia(PluginCall call) {
        final String url = call.getString("url");
        final String formatId = call.getString("formatId", "best");
        final boolean audioOnly = Boolean.TRUE.equals(call.getBoolean("audioOnly"));
        final String requestedFilename = call.getString("filename");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL tidak boleh kosong.");
            return;
        }
        executor.execute(() -> {
            File outputFile = null;
            DownloadNotificationHelper notifications = new DownloadNotificationHelper(getContext());
            activeDownloadOwner = this;
            downloadCanceled = false;
            downloadTaskActive = true;
            DownloadForegroundService.start(getContext());
            try {
                ensureEngineInitialized();
                File downloadDir = DownloadedFileStore.getOrCreateDownloadDir(getContext());
                String safeName = sanitizeFilename(requestedFilename);
                boolean isAudio = audioOnly || (formatId != null && formatId.startsWith("mp3-"));
                String label = isAudio ? "MP3" : resolveFormatLabel(formatId);
                String ext = isAudio ? "mp3" : "mp4";
                String baseName = stripExtension(safeName);
                String finalBase = baseName + " [" + label + "]";

                File candidate = new File(downloadDir, finalBase + "." + ext);
                int counter = 1;
                while (candidate.exists()) {
                    finalBase = baseName + " [" + label + "] (" + counter + ")";
                    candidate = new File(downloadDir, finalBase + "." + ext);
                    counter++;
                }

                String outputTemplate = new File(downloadDir, finalBase.replace("%", "%%") + ".%(ext)s")
                    .getAbsolutePath();

                YoutubeDLRequest request = new YoutubeDLRequest(url.trim());
                request.addOption("-o", outputTemplate);
                request.addOption("--no-playlist");
                request.addOption("--no-mtime");
                request.addOption("--continue");
                applyBypassOptions(request);

                if (isAudio) {
                    int bitrate = parseAudioBitrate(formatId, 192);
                    request.addOption("-f", "bestaudio/best");
                    request.addOption("--extract-audio");
                    request.addOption("--audio-format", "mp3");
                    request.addOption("--audio-quality", bitrate + "K");
                } else {
                    request.addOption("-f", videoSelectorFor(formatId));
                    request.addOption("--merge-output-format", "mp4");
                    request.addOption("--remux-video", "mp4");
                }

                notifications.start();
                for (int attempt = 0; ; attempt++) {
                    if (downloadCanceled) {
                        throw new YoutubeDL.CanceledException();
                    }
                    String processId = "unduhmedia-" + System.currentTimeMillis() + "-" + attempt;
                    try {
                        executeDownload(request, processId, formatId, notifications, downloadDir, finalBase);
                        break;
                    } catch (Exception firstError) {
                        if (downloadCanceled || isCanceledError(firstError)) {
                            throw firstError;
                        }
                        if (attempt == 0 && isYoutubeUrl(url) && isHttp403(firstError)) {
                            request.addOption("--extractor-args", "youtube:player_client=android,web_safari");
                            continue;
                        }
                        throw firstError;
                    }
                }

                outputFile = findOutputFile(downloadDir, finalBase, ext);
                if (outputFile == null || !outputFile.exists()) {
                    outputFile = findNewestFile(downloadDir);
                }
                if (outputFile == null || !outputFile.exists()) {
                    String missingMessage = "File hasil unduhan tidak ditemukan di penyimpanan.";
                    notifications.showError(missingMessage);
                    call.reject(missingMessage);
                    return;
                }

                MediaScannerConnection.scanFile(
                    getContext().getApplicationContext(),
                    new String[]{outputFile.getAbsolutePath()},
                    null,
                    null
                );
                DownloadedFileStore.exportMediaToDownloads(
                    getContext().getApplicationContext(),
                    outputFile
                );
                notifications.showSuccess(outputFile.getName());

                JSObject result = new JSObject();
                result.put("filename", outputFile.getName());
                result.put("path", outputFile.getAbsolutePath());
                result.put("size", outputFile.length());
                result.put("dir", "Download/UnduhMedia");
                call.resolve(result);
            } catch (Exception e) {
                if (downloadCanceled || isCanceledError(e)) {
                    notifications.showCanceled();
                    call.reject("Unduhan dibatalkan.", "CANCELED");
                    return;
                }
                if (outputFile != null && outputFile.exists()) {
                    MediaScannerConnection.scanFile(
                        getContext().getApplicationContext(),
                        new String[]{outputFile.getAbsolutePath()},
                        null,
                        null
                    );
                }
                String message = classifyError(e);
                notifications.showError(message);
                call.reject(message);
            } finally {
                downloadTaskActive = false;
                activeDownloadProcessId = null;
                if (activeDownloadOwner == this) {
                    activeDownloadOwner = null;
                }
                DownloadForegroundService.stop(getContext());
            }
        });
    }

    private void executeDownload(
        YoutubeDLRequest request,
        String processId,
        String formatId,
        DownloadNotificationHelper notifications,
        File downloadDir,
        String finalBase
    ) throws Exception {
        activeDownloadProcessId = processId;
        final DownloadProgressTracker tracker = new DownloadProgressTracker(downloadDir, finalBase);
        try {
            YoutubeDL.getInstance().execute(request, processId, new kotlin.jvm.functions.Function3<Float, Long, String, kotlin.Unit>() {
                @Override
                public kotlin.Unit invoke(Float progress, Long etaInSeconds, String id) {
                    float rawProgress = progress == null ? 0f : progress;
                    int normalizedProgress = Math.max(0, Math.min(100, Math.round(rawProgress)));
                    Long eta = (etaInSeconds != null && etaInSeconds >= 0) ? etaInSeconds : null;
                    long now = SystemClock.elapsedRealtime();
                    ProgressSample sample = tracker.sample(now, normalizedProgress);

                    notifications.updateProgress(
                        normalizedProgress,
                        eta,
                        sample.speedBytesPerSec,
                        sample.downloadedBytes,
                        sample.totalBytes
                    );

                    if (tracker.shouldEmitWebView(now, normalizedProgress)) {
                        JSObject data = new JSObject();
                        data.put("progress", normalizedProgress);
                        data.put("eta", eta == null ? JSONObject.NULL : eta.doubleValue());
                        data.put("formatId", formatId);
                        data.put(
                            "speedBytesPerSec",
                            sample.speedBytesPerSec == null
                                ? JSONObject.NULL
                                : sample.speedBytesPerSec.doubleValue()
                        );
                        data.put(
                            "downloadedBytes",
                            sample.downloadedBytes == null
                                ? JSONObject.NULL
                                : sample.downloadedBytes.doubleValue()
                        );
                        data.put(
                            "totalBytes",
                            sample.totalBytes == null
                                ? JSONObject.NULL
                                : sample.totalBytes.doubleValue()
                        );
                        notifyListeners("downloadProgress", data);
                    }
                    return kotlin.Unit.INSTANCE;
                }
            });
        } finally {
            if (processId.equals(activeDownloadProcessId)) {
                activeDownloadProcessId = null;
            }
        }
    }

    private static final class ProgressSample {
        final Long downloadedBytes;
        final Long totalBytes;
        final Long speedBytesPerSec;

        ProgressSample(Long downloadedBytes, Long totalBytes, Long speedBytesPerSec) {
            this.downloadedBytes = downloadedBytes;
            this.totalBytes = totalBytes;
            this.speedBytesPerSec = speedBytesPerSec;
        }
    }

    private static final class DownloadProgressTracker {
        private static final long MIN_EVENT_INTERVAL_MS = 400L;
        private static final long MIN_SPEED_SAMPLE_MS = 200L;

        private final File downloadDir;
        private final String basePrefix;
        private long lastBytes = -1L;
        private long lastSampleAt = 0L;
        private long lastEmitAt = 0L;
        private Long smoothedSpeed = null;

        DownloadProgressTracker(File downloadDir, String basePrefix) {
            this.downloadDir = downloadDir;
            this.basePrefix = basePrefix;
        }

        synchronized ProgressSample sample(long now, int percent) {
            long bytes = measureDownloadedBytes(downloadDir, basePrefix);
            Long downloaded = bytes > 0 ? bytes : null;
            Long total = null;
            if (downloaded != null) {
                if (percent >= 100) {
                    total = downloaded;
                } else if (percent > 0) {
                    long estimated = Math.round(bytes / (percent / 100.0));
                    total = Math.max(estimated, bytes);
                }
            }
            if (bytes > 0) {
                if (lastBytes < 0) {
                    lastBytes = bytes;
                    lastSampleAt = now;
                } else if (now - lastSampleAt >= MIN_SPEED_SAMPLE_MS) {
                    long deltaBytes = Math.max(0L, bytes - lastBytes);
                    long deltaMs = now - lastSampleAt;
                    long instantSpeed = deltaBytes * 1000L / deltaMs;
                    smoothedSpeed = smoothedSpeed == null
                        ? instantSpeed
                        : (smoothedSpeed * 2L + instantSpeed) / 3L;
                    lastBytes = bytes;
                    lastSampleAt = now;
                }
            }
            Long speed = (smoothedSpeed != null && smoothedSpeed > 0) ? smoothedSpeed : null;
            return new ProgressSample(downloaded, total, speed);
        }

        synchronized boolean shouldEmitWebView(long now, int percent) {
            if (lastEmitAt == 0L || percent >= 100 || now - lastEmitAt >= MIN_EVENT_INTERVAL_MS) {
                lastEmitAt = now;
                return true;
            }
            return false;
        }
    }

    private static long measureDownloadedBytes(File dir, String prefix) {
        if (dir == null || prefix == null) {
            return 0L;
        }
        File[] files = dir.listFiles();
        if (files == null) {
            return 0L;
        }
        long total = 0L;
        for (File file : files) {
            if (!file.isFile()) {
                continue;
            }
            String name = file.getName();
            if (!name.startsWith(prefix)) {
                continue;
            }
            if (name.endsWith(".ytdl") || name.endsWith(".temp")) {
                continue;
            }
            total += file.length();
        }
        return total;
    }

    private static boolean isCanceledError(Throwable error) {
        for (Throwable current = error; current != null; current = current.getCause()) {
            if (current instanceof YoutubeDL.CanceledException) {
                return true;
            }
        }
        return false;
    }

    @PluginMethod
    public void downloadSubtitle(PluginCall call) {
        final String url = call.getString("url");
        final String language = call.getString("language");
        final String requestedFilename = call.getString("filename");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL tidak boleh kosong.");
            return;
        }
        if (language != null && !language.trim().isEmpty() && !language.trim().matches("[A-Za-z0-9_-]{1,20}")) {
            call.reject("Bahasa subtitle tidak valid.");
            return;
        }
        executor.execute(() -> {
            try {
                ensureEngineInitialized();
                File downloadDir = DownloadedFileStore.getOrCreateDownloadDir(getContext());
                Set<String> existingSrt = listSrtNames(downloadDir);

                String safeName = sanitizeFilename(requestedFilename);
                String baseName = stripExtension(safeName);
                String finalBase = baseName + " [Subtitle]";
                int counter = 1;
                while (hasFileWithPrefix(downloadDir, finalBase + ".")) {
                    finalBase = baseName + " [Subtitle] (" + counter + ")";
                    counter++;
                }

                String outputTemplate = new File(downloadDir, finalBase.replace("%", "%%") + ".%(ext)s")
                    .getAbsolutePath();
                YoutubeDLRequest request = new YoutubeDLRequest(url.trim());
                request.addOption("-o", outputTemplate);
                request.addOption("--no-playlist");
                request.addOption("--write-subs");
                request.addOption("--write-auto-subs");
                request.addOption("--sub-format", "srt");
                request.addOption("--convert-subs", "srt");
                request.addOption("--skip-download");
                applyBypassOptions(request);
                if (language != null && !language.trim().isEmpty()) {
                    request.addOption("--sub-langs", language.trim());
                }

                try {
                    YoutubeDL.getInstance().execute(request, "unduhmedia-subs-" + System.currentTimeMillis());
                } catch (Exception firstError) {
                    if (isYoutubeUrl(url) && isHttp403(firstError)) {
                        request.addOption("--extractor-args", "youtube:player_client=android,web_safari");
                        YoutubeDL.getInstance().execute(request, "unduhmedia-subs-retry-" + System.currentTimeMillis());
                    } else {
                        throw firstError;
                    }
                }

                List<File> subtitleFiles = findNewSubtitleFiles(downloadDir, existingSrt, finalBase);
                if (subtitleFiles.isEmpty()) {
                    call.reject("Subtitle tidak tersedia untuk video ini.");
                    return;
                }

                JSONArray filesPayload = new JSONArray();
                String[] paths = new String[subtitleFiles.size()];
                for (int i = 0; i < subtitleFiles.size(); i++) {
                    File file = subtitleFiles.get(i);
                    paths[i] = file.getAbsolutePath();
                    JSONObject entry = new JSONObject();
                    entry.put("filename", file.getName());
                    entry.put("path", file.getAbsolutePath());
                    entry.put("size", file.length());
                    filesPayload.put(entry);
                }
                MediaScannerConnection.scanFile(
                    getContext().getApplicationContext(),
                    paths,
                    null,
                    null
                );

                JSObject result = new JSObject();
                result.put("filename", subtitleFiles.get(0).getName());
                result.put("files", filesPayload);
                result.put("dir", "Download/UnduhMedia");
                call.resolve(result);
            } catch (Exception e) {
                call.reject(classifyError(e));
            }
        });
    }

    private static Set<String> listSrtNames(File dir) {
        Set<String> names = new HashSet<>();
        File[] files = dir.listFiles();
        if (files != null) {
            for (File file : files) {
                if (file.isFile() && file.getName().toLowerCase().endsWith(".srt")) {
                    names.add(file.getName());
                }
            }
        }
        return names;
    }

    private static boolean hasFileWithPrefix(File dir, String prefix) {
        File[] files = dir.listFiles();
        if (files != null) {
            for (File file : files) {
                if (file.isFile() && file.getName().startsWith(prefix)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static List<File> findNewSubtitleFiles(File dir, Set<String> existingSrt, String finalBase) {
        List<File> result = new ArrayList<>();
        File[] files = dir.listFiles();
        if (files != null) {
            for (File file : files) {
                String name = file.getName();
                if (!file.isFile() || !name.toLowerCase().endsWith(".srt") || existingSrt.contains(name)) {
                    continue;
                }
                if (name.startsWith(finalBase + ".")) {
                    result.add(file);
                }
            }
        }
        result.sort(Comparator.comparing(File::getName));
        return result;
    }

    private static String sanitizeFilename(String filename) {
        String name = filename == null ? "" : filename.trim();
        name = name.replaceAll("[<>:\"/\\\\|?*\\u0000-\\u001f]", " ").replaceAll("\\s+", " ").trim();
        if (name.length() > 120) {
            name = name.substring(0, 120).trim();
        }
        if (name.isEmpty()) {
            name = "unduhmedia-media.mp4";
        }
        return name;
    }

    private static int parseAudioBitrate(String formatId, int fallback) {
        if (formatId == null) {
            return fallback;
        }
        try {
            return Integer.parseInt(formatId.substring(formatId.indexOf("mp3-") + 4));
        } catch (Exception e) {
            return fallback;
        }
    }

    private static int parseHeightSelector(String formatId) {
        if (formatId == null) return -1;
        String trimmed = formatId.trim();
        int height = -1;
        if (trimmed.startsWith("height:")) {
            try {
                height = Integer.parseInt(trimmed.substring("height:".length()).trim());
            } catch (NumberFormatException ignored) {
                height = -1;
            }
        } else if (trimmed.startsWith("video-")) {
            try {
                height = Integer.parseInt(trimmed.substring("video-".length()));
            } catch (NumberFormatException ignored) {
                height = -1;
            }
        }
        return height > 0 ? height : -1;
    }

    private static String videoSelectorFor(String formatId) {
        int height = parseHeightSelector(formatId);
        if (height > 0) {
            return "bestvideo[height<=" + height + "][ext=mp4]+bestaudio[ext=m4a]/"
                + "bestvideo[height<=" + height + "]+bestaudio/"
                + "best[height<=" + height + "]";
        }
        if (formatId == null || "best".equals(formatId)) {
            return "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best";
        }
        return formatId;
    }

    private static String resolveFormatLabel(String formatId) {
        int height = parseHeightSelector(formatId);
        if (height > 0) return height + "p";
        return "MP4";
    }

    private static String stripExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.substring(0, dot) : filename;
    }

    private static File findOutputFile(File dir, String base, String ext) {
        File direct = new File(dir, base + "." + ext);
        if (direct.exists()) return direct;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File file : files) {
                String name = file.getName();
                if (name.startsWith(base + ".") || name.startsWith(base + " (")) return file;
            }
        }
        return null;
    }

    private static File findNewestFile(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length == 0) {
            return null;
        }
        List<File> candidates = new ArrayList<>(Arrays.asList(files));
        candidates.sort(Comparator.comparingLong(File::lastModified).reversed());
        return candidates.get(0);
    }

    private static String classifyError(Throwable e) {
        String raw = e.getMessage() == null ? "" : e.getMessage();
        String cleaned = raw.replaceFirst("(?i)^\\s*ERROR:\\s*", "").trim();
        String lower = cleaned.toLowerCase();
        if (lower.contains("private video") || lower.contains("members-only")) {
            return "Konten ini bersifat privat atau membutuhkan login. Gunakan tautan publik.";
        }
        if (!cleaned.isEmpty()) {
            return cleaned;
        }
        return "Tidak dapat memproses tautan saat ini. Pastikan tautan valid dan bersifat publik.";
    }

    private JSONObject buildInfoPayload(Map<String, Object> info, String requestedUrl) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("id", asString(info.get("id")) == null ? "" : asString(info.get("id")));

        String title = asString(info.get("title"));
        payload.put("title", title == null || title.trim().isEmpty() ? "Media Tanpa Judul" : title);

        String[] platform = detectPlatform(requestedUrl);
        payload.put("platform", platform[0]);
        payload.put("platform_label", platform[1]);

        String uploader = asString(info.get("uploader"));
        if (uploader == null) uploader = asString(info.get("channel"));
        if (uploader == null) uploader = asString(info.get("uploader_id"));
        payload.put("uploader", uploader == null ? "Tidak diketahui" : uploader);

        payload.put("uploader_url", asString(info.get("uploader_url")) == null ? asString(info.get("channel_url")) : asString(info.get("uploader_url")));

        Double duration = asDouble(info.get("duration"));
        payload.put("duration", duration != null && duration >= 0 ? (int) Math.round(duration) : JSONObject.NULL);

        payload.put("thumbnail", pickBestThumbnail(info));

        Double viewCount = asDouble(info.get("view_count"));
        payload.put("view_count", viewCount != null && viewCount >= 0 ? viewCount.longValue() : JSONObject.NULL);

        payload.put("upload_date", asString(info.get("upload_date")) == null ? JSONObject.NULL : asString(info.get("upload_date")));
        payload.put("webpage_url", requestedUrl);
        payload.put("ffmpeg_available", true);

        List<Map<String, Object>> rawFormats = extractRawFormats(info.get("formats"));
        JSONArray options = buildFormatOptions(rawFormats, duration);
        payload.put("formats", options);
        payload.put("subtitles", buildSubtitleOptions(info));

        return payload;
    }

    private static JSONArray buildSubtitleOptions(Map<String, Object> info) throws Exception {
        Map<String, Boolean> languages = new LinkedHashMap<>();
        collectCaptionLanguages(info.get("subtitles"), languages, false);
        collectCaptionLanguages(info.get("automatic_captions"), languages, true);

        List<String> codes = new ArrayList<>(languages.keySet());
        Collections.sort(codes);
        JSONArray options = new JSONArray();
        for (String code : codes) {
            JSONObject option = new JSONObject();
            option.put("code", code);
            option.put("label", code);
            option.put("auto", Boolean.TRUE.equals(languages.get(code)));
            options.put(option);
        }
        return options;
    }

    private static void collectCaptionLanguages(Object raw, Map<String, Boolean> out, boolean auto) {
        if (!(raw instanceof Map)) {
            return;
        }
        for (Object keyObj : ((Map<?, ?>) raw).keySet()) {
            if (!(keyObj instanceof String)) {
                continue;
            }
            String code = ((String) keyObj).trim();
            if (code.isEmpty() || out.containsKey(code)) {
                continue;
            }
            out.put(code, auto);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> extractRawFormats(Object raw) {
        List<Map<String, Object>> result = new ArrayList<>();
        if (raw instanceof List) {
            for (Object item : (List<Object>) raw) {
                if (item instanceof Map) {
                    result.add((Map<String, Object>) item);
                }
            }
        }
        return result;
    }

    private static String pickBestThumbnail(Map<String, Object> info) {
        String thumb = asString(info.get("thumbnail"));
        if (thumb != null && (thumb.startsWith("http://") || thumb.startsWith("https://"))) {
            return thumb;
        }
        Object thumbnails = info.get("thumbnails");
        if (thumbnails instanceof List) {
            String best = null;
            long bestArea = -1;
            for (Object item : (List<?>) thumbnails) {
                if (!(item instanceof Map)) continue;
                Map<?, ?> candidate = (Map<?, ?>) item;
                String url = asString(candidate.get("url"));
                if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) continue;
                Double width = asDouble(candidate.get("width"));
                Double height = asDouble(candidate.get("height"));
                long area = (width != null && height != null) ? (long) (width * height) : 0L;
                if (area > bestArea) {
                    bestArea = area;
                    best = url;
                }
            }
            if (best != null) {
                return best;
            }
        }
        return null;
    }

    private static JSONArray buildFormatOptions(List<Map<String, Object>> rawFormats, Double duration) throws Exception {
        Long bestAudioSize = null;
        Map<String, Object> bestAudio = selectBestAudioFormat(rawFormats);
        if (bestAudio != null) {
            bestAudioSize = estimateFilesize(bestAudio, duration);
        }

        Map<Integer, Map<String, Object>> bestByTier = new java.util.HashMap<>();
        for (Map<String, Object> fmt : rawFormats) {
            String vcodec = asString(fmt.get("vcodec"));
            if (vcodec == null || vcodec.equals("none")) continue;
            Double heightVal = asDouble(fmt.get("height"));
            if (heightVal == null || heightVal <= 0) continue;
            int height = (int) Math.round(heightVal);
            Double widthVal = asDouble(fmt.get("width"));
            Integer width = (widthVal != null && widthVal > 0) ? (int) Math.round(widthVal) : null;

            int tier = videoTierForDimensions(width, height);
            if (tier <= 0) continue;

            boolean hasAudio = !isNone(fmt.get("acodec"));
            String ext = asString(fmt.get("ext"));
            boolean isMp4 = ext != null && "mp4".equalsIgnoreCase(ext);
            boolean isH264 = vcodec.toLowerCase().startsWith("avc") || vcodec.toLowerCase().contains("h264");
            Double fps = asDouble(fmt.get("fps"));
            Double tbr = asDouble(fmt.get("tbr"));
            if (tbr == null) tbr = asDouble(fmt.get("vbr"));
            if (tbr == null) tbr = 0.0;

            double[] score = {
                isH264 ? 1 : 0,
                isMp4 ? 1 : 0,
                hasAudio ? 1 : 0,
                (fps != null && fps >= 50) ? 1 : 0,
                tbr,
            };

            Map<String, Object> existing = bestByTier.get(tier);
            if (existing == null || compareScore(score, (double[]) existing.get("score")) > 0) {
                Long videoSize = estimateFilesize(fmt, duration);
                long size = (videoSize != null ? videoSize : 0L);
                if (!hasAudio) {
                    Long audioSize = bestAudioSize != null ? bestAudioSize : 0L;
                    size += audioSize;
                }
                Map<String, Object> entry = new java.util.HashMap<>();
                entry.put("fmt", fmt);
                entry.put("score", score);
                entry.put("has_audio", hasAudio);
                entry.put("size", size);
                entry.put("height", height);
                entry.put("width", width);
                entry.put("fps", (fps != null && fps > 0) ? (int) Math.round(fps) : null);
                entry.put("is_mp4", isMp4);
                bestByTier.put(tier, entry);
            }
        }

        JSONArray options = new JSONArray();
        for (Object[] tierDef : VIDEO_TIERS) {
            int tier = (Integer) tierDef[0];
            String label = (String) tierDef[1];
            Map<String, Object> entry = bestByTier.get(tier);
            if (entry == null) continue;

            @SuppressWarnings("unchecked")
            Map<String, Object> fmt = (Map<String, Object>) entry.get("fmt");
            Integer width = (Integer) entry.get("width");
            int height = (Integer) entry.get("height");
            boolean requiresMerge = !Boolean.TRUE.equals(entry.get("has_audio"));
            String formatId = "height:" + height;

            JSONObject option = new JSONObject();
            option.put("format_id", formatId);
            option.put("type", "video");
            option.put("ext", "mp4");
            option.put("quality", label);
            option.put("resolution", (width != null) ? (width + "\u00d7" + height) : (tier + "p"));
            option.put("height", tier);
            option.put("fps", entry.get("fps") == null ? JSONObject.NULL : entry.get("fps"));
            option.put("filesize", entry.get("size") == null ? JSONObject.NULL : entry.get("size"));
            option.put("has_audio", true);
            option.put("requires_merge", requiresMerge);
            option.put("note", requiresMerge ? "Video HD + Audio (Gabung FFmpeg)" : "Video + Audio");
            option.put("recommended", tier == 1080 || (!bestByTier.containsKey(1080) && tier == 720));
            options.put(option);
        }

        if (options.length() == 0) {
            Long fallbackSize = rawFormats.isEmpty() ? null : estimateFilesize(rawFormats.get(0), duration);
            JSONObject fallback = new JSONObject();
            fallback.put("format_id", "best");
            fallback.put("type", "video");
            fallback.put("ext", "mp4");
            fallback.put("quality", "Kualitas Terbaik (MP4)");
            fallback.put("resolution", "Otomatis");
            fallback.put("height", JSONObject.NULL);
            fallback.put("fps", JSONObject.NULL);
            fallback.put("filesize", fallbackSize == null ? JSONObject.NULL : fallbackSize);
            fallback.put("has_audio", true);
            fallback.put("requires_merge", false);
            fallback.put("note", "Kualitas asli terbaik dari platform");
            fallback.put("recommended", true);
            options.put(fallback);
        }

        for (int i = 0; i < AUDIO_MP3_TIERS.length; i++) {
            int bitrate = (Integer) AUDIO_MP3_TIERS[i][0];
            String label = (String) AUDIO_MP3_TIERS[i][1];
            Long approxSize = (duration != null && duration > 0)
                ? (long) ((bitrate * 1000.0 / 8.0) * duration)
                : null;
            JSONObject option = new JSONObject();
            option.put("format_id", "mp3-" + bitrate);
            option.put("type", "audio");
            option.put("ext", "mp3");
            option.put("quality", "Audio MP3 " + label);
            option.put("resolution", label);
            option.put("height", JSONObject.NULL);
            option.put("fps", JSONObject.NULL);
            option.put("filesize", approxSize == null ? JSONObject.NULL : approxSize);
            option.put("has_audio", true);
            option.put("requires_merge", false);
            option.put("note", AUDIO_MP3_NOTES[i]);
            option.put("recommended", bitrate == 192);
            option.put("available", true);
            options.put(option);
        }

        return options;
    }

    private static Map<String, Object> selectBestAudioFormat(List<Map<String, Object>> rawFormats) {
        Map<String, Object> best = null;
        double bestScore = -1;
        for (Map<String, Object> fmt : rawFormats) {
            if (isNone(fmt.get("acodec")) || !isNone(fmt.get("vcodec"))) continue;
            Double abr = asDouble(fmt.get("abr"));
            if (abr == null) abr = asDouble(fmt.get("tbr"));
            if (abr == null) abr = 0.0;
            Double size = asDouble(fmt.get("filesize"));
            double score = abr + (size != null ? 1.0 : 0.0);
            if (score > bestScore) {
                bestScore = score;
                best = fmt;
            }
        }
        return best;
    }

    private static int videoTierForDimensions(Integer width, int height) {
        int reference = (width != null && width > 0 && height > width) ? width : height;
        for (Object[] tierDef : VIDEO_TIERS) {
            if (reference >= (Integer) tierDef[0] - 40) {
                return (Integer) tierDef[0];
            }
        }
        return -1;
    }

    private static Long estimateFilesize(Map<String, Object> fmt, Double duration) {
        if (duration == null || duration <= 0) {
            return null;
        }
        Double tbr = asDouble(fmt.get("tbr"));
        if (tbr == null) tbr = asDouble(fmt.get("vbr"));
        if (tbr == null || tbr <= 0) {
            return null;
        }
        return (long) ((tbr * 1000.0 / 8.0) * duration);
    }

    private static int compareScore(double[] a, double[] b) {
        for (int i = 0; i < a.length; i++) {
            int cmp = Double.compare(a[i], b[i]);
            if (cmp != 0) {
                return cmp;
            }
        }
        return 0;
    }

    private static boolean isNone(Object value) {
        return value == null || "none".equals(value);
    }

    private static Double asDouble(Object value) {
        if (value instanceof Number) {
            return ((Number) value).doubleValue();
        }
        if (value instanceof String) {
            try {
                return Double.parseDouble((String) value);
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static String asString(Object value) {
        if (value instanceof String) {
            String s = (String) value;
            return s.isEmpty() ? null : s;
        }
        if (value instanceof Number) {
            return String.valueOf(value);
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> jsonToMap(JSONObject json) throws Exception {
        Map<String, Object> map = new java.util.HashMap<>();
        Iterator<String> keys = json.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            Object value = json.get(key);
            if (value instanceof JSONObject) {
                value = jsonToMap((JSONObject) value);
            } else if (value instanceof JSONArray) {
                value = jsonArrayToList((JSONArray) value);
            } else if (value == JSONObject.NULL) {
                value = null;
            }
            map.put(key, value);
        }
        return map;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> jsonArrayToList(JSONArray array) throws Exception {
        List<Object> list = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            Object value = array.get(i);
            if (value instanceof JSONObject) {
                value = jsonToMap((JSONObject) value);
            } else if (value instanceof JSONArray) {
                value = jsonArrayToList((JSONArray) value);
            } else if (value == JSONObject.NULL) {
                value = null;
            }
            list.add(value);
        }
        return list;
    }

    private static String[] detectPlatform(String url) {
        String lower = url.toLowerCase();
        if (lower.contains("youtube.com") || lower.contains("youtu.be")) {
            return new String[]{"youtube", "YouTube"};
        }
        if (lower.contains("instagram")) {
            return new String[]{"instagram", "Instagram"};
        }
        if (lower.contains("facebook") || lower.contains("fb.watch") || lower.contains("fb.com")) {
            return new String[]{"facebook", "Facebook"};
        }
        if (lower.contains("tiktok")) {
            return new String[]{"tiktok", "TikTok"};
        }
        if (lower.contains("x.com") || lower.contains("twitter.com")) {
            return new String[]{"x", "X (Twitter)"};
        }
        return new String[]{"other", "Web"};
    }
}
