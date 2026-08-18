package com.jobradar.companion.storage

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.jobradar.companion.notification.NotificationPayload
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/**
 * Persisted notification event record.
 *
 * Idempotent by (deviceId, eventId) — re-delivery of the same notification
 * produces the same deterministic eventId and will not create a duplicate row.
 */
@Entity(
    tableName = "notification_events",
    indices = [
        Index(value = ["deviceId", "eventId"], unique = true),
        Index(value = ["state"]),
        Index(value = ["createdAt"]),
    ],
)
data class NotificationEventEntity(
    @PrimaryKey(autoGenerate = true) val rowId: Long = 0,
    val eventId: String,
    val deviceId: String,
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
    val payloadHash: String,
    /** Serialized minimized payload, retained for upload. */
    val payloadJson: String,
    val state: EventState,
    val attemptCount: Int,
    val lastError: String?,
    val createdAt: Long,
    val lastAttemptAt: Long?,
    val sentAt: Long?,
) {
    companion object {
        private val json = Json { encodeDefaults = true; ignoreUnknownKeys = true }

        fun fromPayload(eventId: String, deviceId: String, payload: NotificationPayload): NotificationEventEntity {
            val now = System.currentTimeMillis()
            return NotificationEventEntity(
                eventId = eventId,
                deviceId = deviceId,
                packageName = payload.packageName,
                notificationKey = payload.notificationKey,
                postTime = payload.postTime,
                title = payload.title,
                text = payload.text,
                bigText = payload.bigText,
                subText = payload.subText,
                summaryText = payload.summaryText,
                category = payload.category,
                groupKey = payload.groupKey,
                channelId = payload.channelId,
                isGroupSummary = payload.isGroupSummary,
                hasContentIntent = payload.hasContentIntent,
                hasDeleteIntent = payload.hasDeleteIntent,
                extrasKeys = payload.extrasKeys,
                payloadHash = payload.payloadHash,
                payloadJson = json.encodeToString(payload),
                state = EventState.PENDING,
                attemptCount = 0,
                lastError = null,
                createdAt = now,
                lastAttemptAt = null,
                sentAt = null,
            )
        }
    }
}

enum class EventState { PENDING, SENT, FAILED }
