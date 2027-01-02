package com.tsuryuuu.unduhmedia;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

/**
 * Utilitas akses file hasil unduhan. Semua akses dibatasi ketat ke folder
 * UnduhMedia milik aplikasi (getExternalFilesDir) yang bebas scoped storage,
 * dan menolak path traversal.
 */
final class DownloadedFileStore {

    private static final String TAG = "DownloadedFileStore";
    static final String DOWNLOAD_SUBDIR = "UnduhMedia";

    private DownloadedFileStore() {}

    private static File resolveBaseDir(Context context) {
        File base = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = new File(context.getFilesDir(), Environment.DIRECTORY_DOWNLOADS);
        }
        return new File(base, DOWNLOAD_SUBDIR);
    }

    static File getDownloadDirIfExists(Context context) {
        File dir = resolveBaseDir(context);
        return (dir.exists() && dir.isDirectory()) ? dir : null;
    }

    static File getOrCreateDownloadDir(Context context) throws IOException {
        File dir = resolveBaseDir(context);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Gagal membuat folder unduhan di penyimpanan.");
        }
        return dir;
    }

    /**
     * Menyalin file media (MP4/MP3) ke MediaStore Downloads (Android 10+) agar
     * tetap muncul di galeri/file manager pengguna. Sumber utama aplikasi tetap
     * file di folder app-specific; kegagalan ekspor tidak menggagalkan unduhan.
     */
    static void exportMediaToDownloads(Context context, File source) {
        if (source == null || !source.isFile()) {
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return;
        }
        String name = source.getName();
        String ext = extensionOf(name);
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeTypeFor(ext, name));
        values.put(
            MediaStore.MediaColumns.RELATIVE_PATH,
            Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOAD_SUBDIR
        );
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);

        Uri item = null;
        try {
            item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (item == null) {
                Log.w(TAG, "MediaStore Downloads mengembalikan URI null untuk " + name);
                return;
            }
            try (InputStream in = new FileInputStream(source);
                 OutputStream out = resolver.openOutputStream(item)) {
                if (out == null) {
                    throw new IOException("Output stream MediaStore tidak tersedia.");
                }
                byte[] buffer = new byte[8192];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
                out.flush();
            }
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(item, values, null, null);
        } catch (Exception e) {
            Log.w(TAG, "Gagal mengekspor file ke MediaStore Downloads: " + name, e);
            if (item != null) {
                try {
                    resolver.delete(item, null, null);
                } catch (Exception ignored) {
                    // Abaikan kegagalan pembersihan entri MediaStore yang belum selesai.
                }
            }
        }
    }

    static File resolveDownloadFile(Context context, String filename) throws IOException {
        if (filename == null || filename.trim().isEmpty()) {
            throw new IOException("Nama file tidak valid.");
        }
        String name = filename.trim();
        if (name.contains("/") || name.contains("\\") || name.equals(".") || name.equals("..") || name.indexOf('\0') >= 0) {
            throw new IOException("Nama file tidak valid.");
        }

        File dir = getDownloadDirIfExists(context);
        if (dir == null) {
            throw new IOException("File tidak ditemukan di folder UnduhMedia.");
        }

        File canonicalDir = dir.getCanonicalFile();
        File target = new File(canonicalDir, name).getCanonicalFile();
        if (!target.getPath().startsWith(canonicalDir.getPath() + File.separator)) {
            throw new IOException("Akses file ditolak.");
        }
        if (!target.exists() || !target.isFile()) {
            throw new IOException("File tidak ditemukan.");
        }
        return target;
    }

    static String extensionOf(String filename) {
        if (filename == null) {
            return "";
        }
        int dot = filename.lastIndexOf('.');
        if (dot <= 0 || dot == filename.length() - 1) {
            return "";
        }
        return filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    static String mimeTypeFor(String ext, String filename) {
        String extension = (ext == null || ext.isEmpty()) ? extensionOf(filename) : ext.toLowerCase(Locale.ROOT);
        switch (extension) {
            case "mp4":
            case "m4v":
                return "video/mp4";
            case "mp3":
                return "audio/mpeg";
            case "srt":
                return "application/x-subrip";
            case "m4a":
                return "audio/mp4";
            case "webm":
                return "video/webm";
            default:
                return "application/octet-stream";
        }
    }
}
