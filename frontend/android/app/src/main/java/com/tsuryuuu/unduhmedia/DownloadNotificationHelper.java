package com.tsuryuuu.unduhmedia;

import android.Manifest;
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
    private static final int NOTIFICATION_ID = 1001;
    private static final long MIN_UPDATE_INTERVAL_MS = 1000L;

    private final Context context;
    private final NotificationManagerCompat notificationManager;
    private final NotificationManager systemManager;
    private int lastPercent = -1;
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

    void start() {
        lastPercent = -1;
        lastUpdateAt = 0L;
        updateProgress(0, null);
    }

    void updateProgress(int percent, Long etaSeconds) {
        int clamped = Math.max(0, Math.min(100, percent));
        long now = System.currentTimeMillis();
        if (lastPercent == clamped && now - lastUpdateAt < MIN_UPDATE_INTERVAL_MS) {
            return;
        }
        lastPercent = clamped;
        lastUpdateAt = now;

        String etaLabel = etaSeconds != null ? formatEta(etaSeconds) : null;
        String text = clamped + "%" + (etaLabel != null ? " • sisa " + etaLabel : " • menghitung sisa waktu");
        NotificationCompat.Builder builder = baseBuilder()
            .setContentTitle("Mengunduh media")
            .setContentText(text)
            .setOngoing(true)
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
