package com.jobradar.companion.bridge

/**
 * Typed errors for the bridge transport layer.
 * Maps to server error codes where applicable.
 */
sealed class BridgeError(message: String, cause: Throwable? = null) : Exception(message, cause) {
    class NotPaired : BridgeError("Device is not paired")
    class SecurePrefsUnavailable : BridgeError("Encrypted storage unavailable")
    class Network(message: String, cause: Throwable?) : BridgeError(message, cause)
    class Timeout(message: String) : BridgeError(message)
    class HttpError(val statusCode: Int, val code: String, val serverMessage: String) :
        BridgeError("HTTP $statusCode: $code — $serverMessage")
    class BodyTooLarge(actualBytes: Int, limit: Int) :
        BridgeError("Request body $actualBytes bytes exceeds limit $limit")
    class PairingFailed(val code: String, message: String) : BridgeError("$code: $message")
}
