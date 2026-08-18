package com.jobradar.companion.notification

import android.app.Notification
import android.content.pm.PackageManager
import android.os.Build
import android.service.notification.StatusBarNotification
import android.util.Log

/**
 * Extracts only allowlisted fields from a [StatusBarNotification].
 *
 * Design constraints (see docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md):
 *  - Package filter is applied FIRST, before any field extraction.
 *  - Only approved text/structural fields are read.
 *  - Extras are reduced to key names only — values are never serialized.
 *  - PendingIntents are never serialized; only their presence is recorded.
 */
object NotificationParser {

    private const val TAG = "NotificationParser"
    private const val MAX_EXTRAS_KEYS = 64
    private const val MAX_TEXT_LEN = 8192
    private const val MAX_SHORT_LEN = 1024

    /**
     * Parse a posted notification into a minimized [NotificationPayload], or
     * return null if the package is not allowlisted or no usable data exists.
     */
    fun parse(sbn: StatusBarNotification): NotificationPayload? {
        val packageName = sbn.packageName
        if (!FacebookPackages.isAllowed(packageName)) return null

        val notification = sbn.notification ?: return null
        val extras = notification.extras

        val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim()?.take(MAX_SHORT_LEN)
        val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim()?.take(MAX_TEXT_LEN)
        val bigText = extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim()?.take(MAX_TEXT_LEN)
        val subText = extras?.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim()?.take(MAX_SHORT_LEN)
        val summaryText = extras?.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString()?.trim()?.take(MAX_SHORT_LEN)

        val extrasKeys: List<String> = try {
            extras?.keySet()
                ?.toList()
                ?.sorted()
                ?.take(MAX_EXTRAS_KEYS)
                .orEmpty()
        } catch (e: Exception) {
            Log.w(TAG, "Failed to read extras keys", e)
            emptyList()
        }

        val groupKey = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) notification.group else null
        val channelId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) notification.channelId else null
        val isGroupSummary = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) else false

        val payload = NotificationPayload(
            packageName = packageName,
            notificationKey = sbn.key,
            postTime = sbn.postTime,
            title = title?.takeIf { it.isNotEmpty() },
            text = text?.takeIf { it.isNotEmpty() },
            bigText = bigText?.takeIf { it.isNotEmpty() },
            subText = subText?.takeIf { it.isNotEmpty() },
            summaryText = summaryText?.takeIf { it.isNotEmpty() },
            category = notification.category?.takeIf { it.isNotEmpty() },
            groupKey = groupKey?.takeIf { it.isNotEmpty() },
            channelId = channelId?.takeIf { it.isNotEmpty() },
            isGroupSummary = isGroupSummary,
            hasContentIntent = notification.contentIntent != null,
            hasDeleteIntent = notification.deleteIntent != null,
            extrasKeys = extrasKeys,
        )

        // Discard notifications with no textual content and no intent — nothing useful.
        val hasAnyContent = payload.title != null || payload.text != null ||
            payload.bigText != null || payload.subText != null || payload.summaryText != null
        if (!hasAnyContent && !payload.hasContentIntent) {
            Log.d(TAG, "Discarding notification with no content and no contentIntent: key=${sbn.key}")
            return null
        }
        return payload
    }

    /**
     * Resolve a human-readable app name for diagnostics. Falls back to package name.
     */
    fun appName(packageManager: PackageManager, packageName: String): String {
        return try {
            val info = packageManager.getApplicationInfo(packageName, 0)
            packageManager.getApplicationLabel(info).toString()
        } catch (e: PackageManager.NameNotFoundException) {
            packageName
        }
    }
}
