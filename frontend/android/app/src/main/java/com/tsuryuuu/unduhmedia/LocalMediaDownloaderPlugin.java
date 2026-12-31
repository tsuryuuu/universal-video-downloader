package com.tsuryuuu.unduhmedia;

import android.content.Context;
import android.media.MediaScannerConnection;
import android.os.Environment;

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
import java.util.Comparator;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import kotlin.Unit;
import kotlin.jvm.functions.Function3;

/**
 * Plugin Capacitor yang menanamkan engine yt-dlp + ffmpeg (youtubedl-android)
 * langsung di dalam APK sehingga aplikasi dapat mengunduh media tanpa server.
 */
@CapacitorPlugin(name = "LocalMediaDownloader")
public class LocalMediaDownloaderPlugin extends Plugin {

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

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean engineReady = new AtomicBoolean(false);
    private final Object engineLock = new Object();

    private void ensureEngineInitialized() throws Exception {
        synchronized (engineLock) {
            if (engineReady.get()) {
                return;
            }
            Context context = getContext().getApplicationContext();
            FFmpeg.getInstance().init(context);
            YoutubeDL.getInstance().init(context);
            engineReady.set(true);
        }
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
            try {
                ensureEngineInitialized();
                File downloadDir = getDownloadDir();
                String safeName = sanitizeFilename(requestedFilename);
                String outputTemplate = new File(downloadDir, safeName.replace("%", "%%")).getAbsolutePath();

                YoutubeDLRequest request = new YoutubeDLRequest(url.trim());
                request.addOption("-o", outputTemplate);
                request.addOption("--no-playlist");
                request.addOption("--no-mtime");

                if (audioOnly || formatId.startsWith("mp3-")) {
                    int bitrate = parseAudioBitrate(formatId, 192);
                    request.addOption("-f", "bestaudio/best");
                    request.addOption("--extract-audio");
                    request.addOption("--audio-format", "mp3");
                    request.addOption("--audio-quality", bitrate + "K");
                } else {
                    request.addOption("-f", videoSelectorFor(formatId));
                    request.addOption("--merge-output-format", "mp4");
                }

                String processId = "unduhmedia-" + System.currentTimeMillis();
                YoutubeDL.getInstance().execute(request, processId, new Function3<Float, Long, String, Unit>() {
                    @Override
                    public Unit invoke(Float progress, Long etaInSeconds, String id) {
                        JSObject data = new JSObject();
                        data.put("progress", progress);
                        data.put("eta", etaInSeconds);
                        data.put("formatId", formatId);
                        notifyListeners("downloadProgress", data);
                        return Unit.INSTANCE;
                    }
                });

                outputFile = new File(downloadDir, safeName);
                if (!outputFile.exists()) {
                    outputFile = findNewestFile(downloadDir);
                }
                if (outputFile == null || !outputFile.exists()) {
                    call.reject("File hasil unduhan tidak ditemukan di penyimpanan.");
                    return;
                }

                MediaScannerConnection.scanFile(
                    getContext().getApplicationContext(),
                    new String[]{outputFile.getAbsolutePath()},
                    null,
                    null
                );

                JSObject result = new JSObject();
                result.put("filename", outputFile.getName());
                result.put("path", outputFile.getAbsolutePath());
                result.put("size", outputFile.length());
                result.put("dir", "Download/UnduhMedia");
                call.resolve(result);
            } catch (Exception e) {
                if (outputFile != null && outputFile.exists()) {
                    MediaScannerConnection.scanFile(
                        getContext().getApplicationContext(),
                        new String[]{outputFile.getAbsolutePath()},
                        null,
                        null
                    );
                }
                call.reject(classifyError(e));
            }
        });
    }

    private File getDownloadDir() throws Exception {
        File base = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        File dir = new File(base, "UnduhMedia");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new Exception("Gagal membuat folder unduhan di penyimpanan.");
        }
        return dir;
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

    private static String videoSelectorFor(String formatId) {
        if (formatId != null && formatId.startsWith("video-")) {
            try {
                int height = Integer.parseInt(formatId.substring("video-".length()));
                return "bestvideo[ext=mp4][height<=" + height + "]+bestaudio[ext=m4a]/"
                    + "bestvideo[height<=" + height + "]+bestaudio/"
                    + "best[ext=mp4][height<=" + height + "]/"
                    + "best[height<=" + height + "]/best";
            } catch (NumberFormatException ignored) {
                // lanjut ke fallback di bawah
            }
        }
        if (formatId == null || "best".equals(formatId)) {
            return "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best";
        }
        return formatId;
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
        String message = e.getMessage() == null ? "" : e.getMessage().toLowerCase();
        if (message.contains("unsupported url")) {
            return "Tautan tidak didukung oleh engine. Gunakan tautan YouTube, Instagram, Facebook, TikTok, atau X.";
        }
        if (message.contains("private") || message.contains("login") || message.contains("sign in") || message.contains("login required")) {
            return "Konten ini bersifat privat atau membutuhkan login. Gunakan tautan publik.";
        }
        if (message.contains("404") || message.contains("not found") || message.contains("no video")) {
            return "Video atau postingan tidak ditemukan, telah dihapus, atau tidak mengandung media video.";
        }
        if (message.contains("429") || message.contains("rate limit") || message.contains("rate-limit")) {
            return "Platform sedang membatasi permintaan (rate limit). Tunggu beberapa saat lalu coba lagi.";
        }
        if (message.contains("timed out") || message.contains("timeout") || message.contains("network") || message.contains("connection")) {
            return "Koneksi ke platform terputus atau melewati batas waktu. Periksa internet Anda lalu coba lagi.";
        }
        if (message.contains("not initialized") || message.contains("library not")) {
            return "Engine lokal belum siap. Coba lagi beberapa saat.";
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

        return payload;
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
            if (vcodec == null || "none".equals(vcodec)) continue;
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
                hasAudio ? 1 : 0,
                isMp4 ? 1 : 0,
                isH264 ? 1 : 0,
                (fps != null && fps >= 50) ? 1 : 0,
                tbr,
            };

            Map<String, Object> existing = bestByTier.get(tier);
            if (existing == null || compareScore(score, (double[]) existing.get("score")) > 0) {
                Long size = estimateFilesize(fmt, duration);
                if (!hasAudio && size != null && bestAudioSize != null) {
                    size += (bestAudioSize != null ? bestAudioSize : 0L);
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
            boolean isMp4 = Boolean.TRUE.equals(entry.get("is_mp4"));
            String formatId = (requiresMerge || isMp4)
                ? ("video-" + height)
                : String.valueOf(fmt.get("format_id") == null ? "best" : fmt.get("format_id"));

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
        private static String asString(Object value) {
        if (value instanceof String) {
            try {
                return Double.parseDouble((String) value);
            } catch (NumberFormatException ignored) {
                return null;
            }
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
        if (value instanceof String) {
            String s = (String) value;
            return s.isEmpty() ? null : s;
        }
        if (value instanceof Number) {
            return String.valueOf(value);
        }
        return null;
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
