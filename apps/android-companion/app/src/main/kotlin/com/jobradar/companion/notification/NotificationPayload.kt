package com.jobradar.companion.notification

import kotlinx.serialization.Serializable

/**
 * Minimized, allowlisted payload extracted from a Facebook notification.
 *
 * No arbitrary Android framework objects, PendingIntents, or raw extras are
 * serialized. Only the keys of the extras bundle are retained (names only,
 * never values) to aid diagnostics without leaking personal content.
 */
@Serializable
data class NotificationPayload(
    val packageName: String,
    val notificationKey: String?,
    val postTime: Long,
    val title: String?,
    val text: String?,
    val bigText: String?,
    val subText: String?,
    val summaryText: String?,
    val category: String?,
    val groupKey: String?,
    val channelId: String?,
    val isGroupSummary: Boolean,
    val hasContentIntent: Boolean,
    val hasDeleteIntent: Boolean,
    val extrasKeys: List<String>,
) {
    /**
     * Stable, content-addressed hash of the minimized payload used for local
     * deduplication and server-side idempotency verification. Computed over the
     * fields that define notification identity (excluding volatile postTime).
     */
    val payloadHash: String
        get() = sha256(
            listOfNotNull(
                packageName,
                notificationKey,
                title,
                text,
                bigText,
                subText,
                summaryText,
                category,
                groupKey,
                channelId,
                isGroupSummary.toString(),
                hasContentIntent.toString(),
                hasDeleteIntent.toString(),
                extrasKeys.joinToString(","),
            ).joinToString("\u0001"),
        )

    /**
     * Stable event ID: SHA256(deviceId + notificationKey + postTime).
     * Deterministic so re-delivery of the same notification yields the same ID,
     * enabling server-side idempotency.
     */
    fun eventId(deviceId: String): String =
        sha256("$deviceId\u0001${notificationKey.orEmpty()}\u0001$postTime")
}

/** Allowed Facebook Android packages. Any other package is discarded immediately. */
object FacebookPackages {
    const val KATANA = "com.facebook.katana"
    const val LITE = "com.facebook.lite"
    val ALLOWED: Set<String> = setOf(KATANA, LITE)

    fun isAllowed(packageName: String): Boolean = packageName in ALLOWED
}
