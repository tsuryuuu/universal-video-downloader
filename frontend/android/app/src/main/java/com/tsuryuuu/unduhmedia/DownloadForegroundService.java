package com.tsuryuuu.unduhmedia;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.annotation.Nullable;

/**
 * Foreground service dataSync agar unduhan engine lokal tetap berjalan saat
 * aplikasi di-background atau layar mati. Bila startForeground gagal karena
 * kondisi OS, service berhenti sendiri dan unduhan lanjut di foreground.
 */
public class DownloadForegroundService extends Service {

    private static final String TAG = "UnduhMediaFGS";
    private static final String ACTION_START = "com.tsuryuuu.unduhmedia.action.START_DOWNLOAD";
    static final String ACTION_CANCEL = "com.tsuryuuu.unduhmedia.action.CANCEL_DOWNLOAD";

    static void start(Context context) {
        Context appContext = context.getApplicationContext();
        Intent intent = new Intent(appContext, DownloadForegroundService.class);
        intent.setAction(ACTION_START);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appContext.startForegroundService(intent);
            } else {
                appContext.startService(intent);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Foreground service tidak dapat dimulai; unduhan lanjut di foreground.", e);
        }
    }

    static void stop(Context context) {
        Context appContext = context.getApplicationContext();
        try {
            appContext.stopService(new Intent(appContext, DownloadForegroundService.class));
        } catch (RuntimeException e) {
            Log.w(TAG, "Gagal menghentikan foreground service.", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_CANCEL.equals(action)) {
            boolean canceled = LocalMediaDownloaderPlugin.requestCancelActiveDownload();
            if (!canceled) {
                stopSelf();
            }
            return START_NOT_STICKY;
        }
        if (!ACTION_START.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        Notification notification = new DownloadNotificationHelper(this).buildOngoingNotification();
        try {
            startForeground(DownloadNotificationHelper.NOTIFICATION_ID, notification);
        } catch (RuntimeException e) {
            Log.w(TAG, "startForeground gagal; unduhan lanjut tanpa foreground service.", e);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        stopForeground(STOP_FOREGROUND_DETACH);
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
