package com.jobradar.companion.bridge

import android.content.Context
import android.util.Log
import com.jobradar.companion.bridge.dto.BridgeErrorResponse
import com.jobradar.companion.bridge.dto.HeartbeatRequest
import com.jobradar.companion.bridge.dto.HeartbeatResponse
import com.jobradar.companion.bridge.dto.NotificationEventBatchDto
import com.jobradar.companion.bridge.dto.NotificationEventBatchResponse
import com.jobradar.companion.bridge.dto.NotificationEventDto
import com.jobradar.companion.bridge.dto.NotificationEventResponse
import com.jobradar.companion.bridge.dto.PairingRequest
import com.jobradar.companion.bridge.dto.PairingResponse
import com.jobradar.companion.security.DeviceIdentity
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * HTTPS transport for the JobRadar bridge API.
 *
 * Endpoints (must match apps/server/src/modules/bridge/bridge-routes.ts):
 *  - POST /api/android/pair            (no auth)
 *  - POST /api/android/events          (device auth)
 *  - POST /api/android/events/batch    (device auth)
 *  - POST /api/android/heartbeat       (device auth)
 *
 * Enforces request body size limits and timeouts. Retries are handled by
 * WorkManager (see [UploadWorker]).
 */
class BridgeTransport(private val context: Context) {

    private val json = Json {
        encodeDefaults = true
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
        .readTimeout(READ_TIMEOUT_S, TimeUnit.SECONDS)
        .writeTimeout(WRITE_TIMEOUT_S, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false) // WorkManager handles retries
        .build()

    // --- Pairing (no device auth) ---

    fun pair(serverBaseUrl: String, request: PairingRequest): PairingResponse {
        val body = json.encodeToString(request)
        val response = post("$serverBaseUrl/api/android/pair", body, authHeaders = null)
        return json.decodeFromString(response)
    }

    // --- Notification events (device auth) ---

    fun sendEvent(event: NotificationEventDto): NotificationEventResponse {
        val (serverUrl, auth) = requireAuth()
        val body = json.encodeToString(event)
        checkBodySize(body)
        val raw = post("$serverUrl/api/android/events", body, auth)
        return json.decodeFromString(raw)
    }

    fun sendBatch(batch: NotificationEventBatchDto): NotificationEventBatchResponse {
        val (serverUrl, auth) = requireAuth()
        val body = json.encodeToString(batch)
        checkBodySize(body)
        val raw = post("$serverUrl/api/android/events/batch", body, auth)
        return json.decodeFromString(raw)
    }

    // --- Heartbeat (device auth) ---

    fun heartbeat(request: HeartbeatRequest): HeartbeatResponse {
        val (serverUrl, auth) = requireAuth()
        val body = json.encodeToString(request)
        val raw = post("$serverUrl/api/android/heartbeat", body, auth)
        return json.decodeFromString(raw)
    }

    // --- internals ---

    private fun requireAuth(): Pair<String, DeviceAuthHeaders> {
        val deviceId = DeviceIdentity.getDeviceId(context)
            ?: throw BridgeError.NotPaired()
        val credential = DeviceIdentity.getCredential(context)
            ?: throw BridgeError.NotPaired()
        val serverUrl = DeviceIdentity.getServerUrl(context).trimEnd('/')
        return serverUrl to DeviceAuthHeaders.create(deviceId, credential)
    }

    private fun checkBodySize(body: String) {
        val size = body.toByteArray(Charsets.UTF_8).size
        if (size > MAX_BODY_BYTES) {
            throw BridgeError.BodyTooLarge(size, MAX_BODY_BYTES)
        }
    }

    private fun post(
        url: String,
        jsonBody: String,
        auth: DeviceAuthHeaders?,
    ): String {
        val builder = Request.Builder()
            .url(url)
            .post(jsonBody.toRequestBody(JSON_MEDIA))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
        if (auth != null) {
            auth.toMap().forEach { (k, v) -> builder.header(k, v) }
        }
        val request = builder.build()
        try {
            client.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val errorEnvelope = try {
                        json.decodeFromString<BridgeErrorResponse>(body)
                    } catch (_: Exception) {
                        BridgeErrorResponse("HTTP_ERROR", body.ifEmpty { "no body" })
                    }
                    throw BridgeError.HttpError(
                        response.code,
                        errorEnvelope.error,
                        errorEnvelope.message,
                    )
                }
                return body
            }
        } catch (e: java.net.SocketTimeoutException) {
            throw BridgeError.Timeout("Request to $url timed out")
        } catch (e: BridgeError) {
            throw e
        } catch (e: IOException) {
            throw BridgeError.Network("Network failure to $url: ${e.message}", e)
        }
    }

    companion object {
        private const val TAG = "BridgeTransport"
        private const val CONNECT_TIMEOUT_S = 15L
        private const val READ_TIMEOUT_S = 30L
        private const val WRITE_TIMEOUT_S = 30L
        private const val MAX_BODY_BYTES = 256 * 1024 // 256 KiB
        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    }
}
