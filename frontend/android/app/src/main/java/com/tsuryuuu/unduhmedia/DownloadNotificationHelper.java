package com.tsuryuuu.unduhmedia;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * Notifikasi progres unduhan engine lokal. Semua pemanggilan aman ketika izin
 * POST_NOTIFICATIONS ditolak (unduhan tetap berjalan tanpa notifikasi).
 */
final class DownloadNotificationHelper {

    private static final String CHANNEL_ID = "unduhmedia_downloads";
    static final int NOTIFICATION_ID = 1001;
    private static final long MIN_UPDATE_INTERVAL_MS = 1000L;

    private final Context context;
    private final NotificationManagerCompat notificationManager;
    private final NotificationManager systemManager;
    private long lastUpdateAt = 0L;

    DownloadNotificationHelper(Context context) {
        this.context = context.getApplicationContext();
        this.notificationManager = NotificationManagerCompat.from(this.context);
        this.systemManager = (NotificationManager) this.context.getSystemService(Context.NOTIFICATION_SERVICE);
        ensureChannel();
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && systemManager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Unduhan Media",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Progres unduhan media di UnduhMedia.");
            channel.setShowBadge(false);
            systemManager.createNotificationChannel(channel);
        }
    }

    private boolean canNotify() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        try {
            return notificationManager.areNotificationsEnabled();
        } catch (Exception ignored) {
            return false;
        }
    }

    private PendingIntent openAppIntent() {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, 0, intent, flags);
    }

    private NotificationCompat.Builder baseBuilder() {
        return new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_download)
            .setContentIntent(openAppIntent())
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW);
    }

    private PendingIntent cancelDownloadIntent() {
        Intent intent = new Intent(context, DownloadForegroundService.class);
        intent.setAction(DownloadForegroundService.ACTION_CANCEL);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(context, 1, intent, flags);
    }

    private NotificationCompat.Builder ongoingBuilder() {
        return baseBuilder()
            .setOngoing(true)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "Batalkan",
                cancelDownloadIntent()
            );
    }

    Notification buildOngoingNotification() {
        return ongoingBuilder()
            .setContentTitle("Mengunduh media")
            .setContentText("0% • menyiapkan unduhan")
            .setProgress(100, 0, false)
            .build();
    }

    private void post(NotificationCompat.Builder builder) {
        if (!canNotify()) {
            return;
        }
        try {
            notificationManager.notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
            // Izin dicabut di tengah proses: unduhan tetap lanjut.
        }
    }

    static String formatEta(long etaSeconds) {
        if (etaSeconds < 0) {
            return null;
        }
        long total = etaSeconds;
        long hours = total / 3600;
        long minutes = (total % 3600) / 60;
        long seconds = total % 60;
        if (hours > 0) {
            return String.format(java.util.Locale.US, "%d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format(java.util.Locale.US, "%02d:%02d", minutes, seconds);
    }

    static String formatBytes(Long bytes) {
        if (bytes == null || bytes < 0) {
            return null;
        }
        if (bytes < 1024) {
            return bytes + " B";
        }
        String[] units = {"KB", "MB", "GB", "TB"};
        double value = bytes;
        int unit = -1;
        do {
            value /= 1024.0;
            unit++;
        } while (value >= 1024.0 && unit < units.length - 1);
        String pattern = value >= 100 ? "%.0f %s" : "%.1f %s";
        return String.format(java.util.Locale.US, pattern, value, units[unit]).replace('.', ',');
    }

    private static String formatByteProgress(Long downloadedBytes, Long totalBytes) {
        String downloaded = formatBytes(downloadedBytes);
        if (downloaded == null) {
            return null;
        }
        String total = formatBytes(totalBytes);
        return total == null ? downloaded : downloaded + " / " + total;
    }

    static String formatSpeed(Long bytesPerSec) {
        if (bytesPerSec == null || bytesPerSec <= 0) {
            return null;
        }
        String bytes = formatBytes(bytesPerSec);
        return bytes == null ? null : bytes + "/dtk";
    }

    void start() {
        lastUpdateAt = 0L;
        updateProgress(0, null, null, null, null);
    }

    void updateProgress(
        int percent,
        Long etaSeconds,
        Long speedBytesPerSec,
        Long downloadedBytes,
        Long totalBytes
    ) {
        int clamped = Math.max(0, Math.min(100, percent));
        long now = System.currentTimeMillis();
        if (clamped < 100 && lastUpdateAt != 0L && now - lastUpdateAt < MIN_UPDATE_INTERVAL_MS) {
            return;
        }
        lastUpdateAt = now;

        StringBuilder text = new StringBuilder();
        text.append(clamped).append('%');
        String speedLabel = formatSpeed(speedBytesPerSec);
        if (speedLabel != null) {
            text.append(" • ").append(speedLabel);
        }
        String bytesLabel = formatByteProgress(downloadedBytes, totalBytes);
        if (bytesLabel != null) {
            text.append(" • ").append(bytesLabel);
        }
        String etaLabel = etaSeconds != null ? formatEta(etaSeconds) : null;
        text.append(etaLabel != null ? " • sisa " + etaLabel : " • menghitung sisa waktu");

        NotificationCompat.Builder builder = ongoingBuilder()
            .setContentTitle("Mengunduh media")
            .setContentText(text.toString())
            .setProgress(100, clamped, false);
        post(builder);
    }

    void showSuccess(String filename) {
        NotificationCompat.Builder builder = baseBuilder()
            .setContentTitle("Unduhan selesai")
            .setContentText(filename)
            .setOngoing(false)
            .setAutoCancel(true);
        post(builder);
    }

    void showCanceled() {
        NotificationCompat.Builder builder = baseBuilder()
            .setContentTitle("Unduhan dibatalkan")
            .setContentText("Unduhan dibatalkan oleh pengguna.")
            .setOngoing(false)
            .setAutoCancel(true);
        post(builder);
    }

    void showError(String message) {
        String text = message == null ? "Unduhan gagal." : message;
        if (text.length() > 180) {
            text = text.substring(0, 177) + "...";
        }
        NotificationCompat.Builder builder = baseBuilder()
            .setContentTitle("Unduhan gagal")
            .setContentText(text)
            .setOngoing(false)
            .setAutoCancel(true);
        post(builder);
    }
}
