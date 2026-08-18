package com.jobradar.companion.bridge

import com.jobradar.companion.security.NonceGenerator

/**
 * Builds the device authentication headers required by the server bridge API.
 *
 * Headers (must match server extractDeviceAuth in bridge-routes.ts):
 *  - X-Device-Id: UUID issued during pairing
 *  - X-Device-Credential: per-device secret
 *  - X-Timestamp: epoch milliseconds as string (server validates skew window)
 *  - X-Nonce: random per-request value (server enforces replay protection)
 */
data class DeviceAuthHeaders(
    val deviceId: String,
    val credential: String,
    val timestamp: String,
    val nonce: String,
) {
    companion object {
        fun create(deviceId: String, credential: String): DeviceAuthHeaders =
            DeviceAuthHeaders(
                deviceId = deviceId,
                credential = credential,
                timestamp = System.currentTimeMillis().toString(),
                nonce = NonceGenerator.generate(),
            )
    }

    fun toMap(): Map<String, String> = mapOf(
        "X-Device-Id" to deviceId,
        "X-Device-Credential" to credential,
        "X-Timestamp" to timestamp,
        "X-Nonce" to nonce,
    )
}
