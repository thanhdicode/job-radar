package com.jobradar.companion.diagnostics

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.text.TextUtils
import com.jobradar.companion.notification.FacebookNotificationListener
import com.jobradar.companion.security.DeviceIdentity

/**
 * Evaluates the current notification capability level of this device.
 *
 * The level is derived from:
 *  1. Whether Notification Access is granted for our listener.
 *  2. Whether the device is paired with the server.
 *  3. The stored capability override from settings (if the user has
 *     manually classified based on the FB-0 spike results).
 *
 * Per the bridge doc, the default is FB_DISABLED until measured otherwise.
 */
object CapabilityEvaluator {

    /**
     * Evaluate the current capability level.
     */
    fun evaluate(context: Context): CapabilityLevel {
        // If not paired, no capability to report.
        if (!DeviceIdentity.isPaired(context)) return CapabilityLevel.FB_DISABLED

        // If notification access is not granted, we cannot capture anything.
        if (!isNotificationListenerEnabled(context)) return CapabilityLevel.FB_DISABLED

        // Check for a user-configured override from secure prefs.
        val stored = DeviceIdentity.getSecurePrefs(context).getCapabilityLevel()
        if (stored != null) {
            return parseLevel(stored) ?: CapabilityLevel.FB_OPEN_NOTIFICATION
        }

        // Default: assume open-notification capability once access is granted.
        // The FB-0 spike should refine this; the user can override in settings.
        return CapabilityLevel.FB_OPEN_NOTIFICATION
    }

    /**
     * Returns true if our NotificationListenerService has been granted
     * Notification Access by the user.
     */
    fun isNotificationListenerEnabled(context: Context): Boolean {
        val expected = ComponentName(context, FacebookNotificationListener::class.java)
            .flattenToString()
        val enabledListeners = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners",
        ) ?: return false
        if (enabledListeners.isEmpty()) return false
        val parts = enabledListeners.split(":").toTypedArray()
        for (part in parts) {
            val cn = ComponentName.unflattenFromString(part)
            if (cn != null && TextUtils.equals(cn.flattenToString(), expected)) {
                return true
            }
        }
        return false
    }

    fun parseLevel(value: String): CapabilityLevel? = try {
        CapabilityLevel.valueOf(value)
    } catch (_: IllegalArgumentException) {
        null
    }
}
