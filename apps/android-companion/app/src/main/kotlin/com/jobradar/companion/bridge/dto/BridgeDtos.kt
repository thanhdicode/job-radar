package com.jobradar.companion.bridge.dto

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * DTO matching the server's notificationEventSchema (bridge-schemas.ts).
 * Field names and constraints must stay in sync with the server Zod schema.
 */
@Serializable
data class NotificationEventDto(
    val eventId: String,
    val packageName: String,
    val notificationKey: String? = null,
    val postTime: Long,
    val title: String? = null,
    val text: String? = null,
    val bigText: String? = null,
    val subText: String? = null,
    val summaryText: String? = null,
    val category: String? = null,
    val groupKey: String? = null,
    val channelId: String? = null,
    val isGroupSummary: Boolean = false,
    val hasContentIntent: Boolean = false,
    val hasDeleteIntent: Boolean = false,
    val extrasKeys: List<String> = emptyList(),
    val payloadHash: String,
    val nonce: String,
    val occurredAt: Long,
)

@Serializable
data class NotificationEventBatchDto(val events: List<NotificationEventDto>)

@Serializable
data class NotificationEventResponse(
    val eventId: String,
    val state: String,
    val isNew: Boolean,
)

@Serializable
data class NotificationEventBatchResponse(
    val processed: Int,
    val duplicates: Int,
    val errors: Int,
)

/** Pairing request/response (POST /api/android/pair). */
@Serializable
data class PairingRequest(
    val pairingCode: String,
    val deviceName: String,
    val appVersion: String? = null,
    val androidVersion: String? = null,
    val deviceModel: String? = null,
    val capabilityLevel: String = "FB_DISABLED",
)

@Serializable
data class PairingResponse(
    val deviceId: String,
    val credential: String,
    @SerialName("credentialPrefix") val credentialPrefix: String? = null,
    @SerialName("issuedAt") val issuedAt: String? = null,
)

/** Heartbeat (POST /api/android/heartbeat). */
@Serializable
data class HeartbeatRequest(
    val appVersion: String? = null,
    val androidVersion: String? = null,
    val deviceModel: String? = null,
    val capabilityLevel: String? = null,
    val pendingEventCount: Int = 0,
)

@Serializable
data class HeartbeatResponse(val ok: Boolean = true)

/** Generic server error envelope. */
@Serializable
data class BridgeErrorResponse(val error: String, val message: String)
