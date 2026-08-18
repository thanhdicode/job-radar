package com.jobradar.companion.notification

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.jobradar.companion.ServiceLocator
import com.jobradar.companion.bridge.UploadScheduler
import com.jobradar.companion.security.DeviceIdentity
import com.jobradar.companion.storage.NotificationEventEntity
import com.jobradar.companion.ui.NotificationOpenAction
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * NotificationListenerService that captures Facebook notifications only.
 *
 * Flow (per docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md §9):
 *  1. Read package name.
 *  2. Return immediately if not in allowlist.
 *  3. Extract only approved fields.
 *  4. Create local event ID.
 *  5. Local dedup by notification key + payload hash.
 *  6. Persist pending record (Room).
 *  7. Trigger lightweight immediate upload via WorkManager.
 *  8. Return quickly — no heavy work in the callback.
 */
class FacebookNotificationListener : NotificationListenerService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val dedup = NotificationDedup()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Step 1+2: package filter FIRST, before any allocation/extraction.
        if (!FacebookPackages.isAllowed(sbn.packageName)) return

        // Step 3: extract only approved fields.
        val payload = NotificationParser.parse(sbn) ?: return
        val notification = sbn.notification

        // Step 5: local dedup.
        if (!dedup.isNew(payload)) {
            Log.d(TAG, "Suppressed duplicate notification key=${payload.notificationKey}")
            return
        }

        // Step 4: stable event ID.
        val deviceId = DeviceIdentity.getDeviceId(this) ?: run {
            Log.w(TAG, "Device not paired — dropping notification (no deviceId)")
            return
        }
        val eventId = payload.eventId(deviceId)

        // Step 6: persist pending record.
        scope.launch {
            try {
                val entity = NotificationEventEntity.fromPayload(
                    eventId = eventId,
                    deviceId = deviceId,
                    payload = payload,
                )
                ServiceLocator.eventDao.insert(entity)
                Log.i(TAG, "Captured notification eventId=$eventId pkg=${payload.packageName}")

                // Register the local contentIntent for the open-action workflow.
                // PendingIntents are held in memory only — never serialized.
                NotificationOpenAction.register(eventId, notification.contentIntent)

                // Step 7: trigger immediate upload.
                UploadScheduler.enqueueImmediate(this@FacebookNotificationListener)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to persist notification eventId=$eventId", e)
            }
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        // Only clean up for allowlisted packages.
        if (!FacebookPackages.isAllowed(sbn.packageName)) return
        val deviceId = DeviceIdentity.getDeviceId(this) ?: return
        val payload = NotificationParser.parse(sbn) ?: return
        val eventId = payload.eventId(deviceId)
        NotificationOpenAction.unregister(eventId)
        Log.d(TAG, "Notification removed, unregistered open intent eventId=$eventId")
    }

    override fun onListenerDisconnected() {
        Log.w(TAG, "Notification listener disconnected")
    }

    override fun onListenerConnected() {
        Log.i(TAG, "Notification listener connected")
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "FBNotificationListener"
    }
}
