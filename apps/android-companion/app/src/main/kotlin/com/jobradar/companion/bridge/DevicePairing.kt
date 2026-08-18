package com.jobradar.companion.bridge

import android.content.Context
import android.os.Build
import android.util.Log
import com.jobradar.companion.BuildConfig
import com.jobradar.companion.bridge.dto.PairingRequest
import com.jobradar.companion.bridge.dto.PairingResponse
import com.jobradar.companion.diagnostics.CapabilityEvaluator
import com.jobradar.companion.security.DeviceIdentity

/**
 * Handles the device pairing flow:
 *  1. Send pairing code + device metadata to server /api/android/pair.
 *  2. Receive deviceId + credential.
 *  3. Store credential via Keystore-backed EncryptedSharedPreferences.
 */
class DevicePairing(private val context: Context) {

    private val transport = BridgeTransport(context)

    /**
     * Perform pairing. Returns the server response on success.
     * Throws [BridgeError.PairingFailed] on server-side pairing errors.
     */
    fun pair(serverBaseUrl: String, pairingCode: String, deviceName: String): PairingResponse {
        Log.i(TAG, "Initiating pairing to $serverBaseUrl deviceName=$deviceName")
        val request = PairingRequest(
            pairingCode = pairingCode.trim(),
            deviceName = deviceName.trim().ifEmpty { defaultDeviceName() },
            appVersion = BuildConfig.VERSION_NAME,
            androidVersion = Build.VERSION.RELEASE,
            deviceModel = Build.MANUFACTURER + " " + Build.MODEL,
            capabilityLevel = CapabilityEvaluator.evaluate(context).name,
        )
        val response = try {
            transport.pair(serverBaseUrl, request)
        } catch (e: BridgeError.HttpError) {
            throw BridgeError.PairingFailed(e.code, e.serverMessage)
        } catch (e: BridgeError) {
            throw e
        }
        // Persist credential securely.
        DeviceIdentity.savePairing(context, response.deviceId, response.credential)
        DeviceIdentity.setServerUrl(context, serverBaseUrl.trimEnd('/'))
        Log.i(TAG, "Pairing complete deviceId=${response.deviceId}")
        return response
    }

    /**
     * Remove all stored credentials (unpair).
     */
    fun unpair() {
        DeviceIdentity.clearPairing(context)
        Log.i(TAG, "Device unpaired")
    }

    private fun defaultDeviceName(): String =
        "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    companion object {
        private const val TAG = "DevicePairing"
    }
}
