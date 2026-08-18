package com.jobradar.companion.bridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.jobradar.companion.R
import com.jobradar.companion.security.DeviceIdentity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Lightweight foreground service for on-demand heartbeat execution.
 *
 * The periodic heartbeat is handled by [HeartbeatWorker] via WorkManager.
 * This service exists so the diagnostic UI or external triggers can request
 * an immediate heartbeat while the app is in the background.
 *
 * Per docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md §15, a permanent
 * foreground service is NOT used; this service starts, runs one heartbeat,
 * and stops itself.
 */
class HeartbeatService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
        startForeground(NOTIFICATION_ID, buildNotification())
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        scope.launch {
            try {
                if (DeviceIdentity.isPaired(this@HeartbeatService)) {
                    val transport = BridgeTransport(this@HeartbeatService)
                    val pendingCount = com.jobradar.companion.ServiceLocator.eventDao.pendingCount()
                    val request = com.jobradar.companion.bridge.dto.HeartbeatRequest(
                        appVersion = com.jobradar.companion.BuildConfig.VERSION_NAME,
                        androidVersion = Build.VERSION.RELEASE,
                        deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
                        capabilityLevel = com.jobradar.companion.diagnostics.CapabilityEvaluator
                            .evaluate(this@HeartbeatService).name,
                        pendingEventCount = pendingCount,
                    )
                    transport.heartbeat(request)
                    Log.i(TAG, "Immediate heartbeat sent")
                }
            } catch (e: Exception) {
                Log.w(TAG, "Immediate heartbeat failed: ${e.message}")
            } finally {
                stopSelf(startId)
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun buildNotification(): Notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setContentTitle(getString(R.string.app_name))
        .setContentText(getString(R.string.channel_heartbeat_name))
        .setSmallIcon(R.drawable.ic_launcher_foreground)
        .setOngoing(true)
        .build()

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(NotificationManager::class.java)
            if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                mgr.createNotificationChannel(
                    NotificationChannel(
                        CHANNEL_ID,
                        getString(R.string.channel_heartbeat_name),
                        NotificationManager.IMPORTANCE_LOW,
                    ).apply { description = getString(R.string.channel_heartbeat_desc) },
                )
            }
        }
    }

    companion object {
        private const val TAG = "HeartbeatService"
        private const val CHANNEL_ID = "jobradar_heartbeat"
        private const val NOTIFICATION_ID = 1001

        fun start(context: Context) {
            val intent = Intent(context, HeartbeatService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
