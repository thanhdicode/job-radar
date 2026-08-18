package com.jobradar.companion.security

import android.content.Context
import android.util.Log

/**
 * Accessor for the persisted device identity (deviceId + credential).
 *
 * The credential is stored in [SecurePrefs] (Keystore-backed EncryptedSharedPreferences).
 * The deviceId is a UUID issued by the server during pairing.
 */
object DeviceIdentity {

    private const val TAG = "DeviceIdentity"
    private var cached: SecurePrefs? = null

    private fun prefs(context: Context): SecurePrefs =
        cached ?: synchronized(this) {
            cached ?: SecurePrefs(context.applicationContext).also { cached = it }
        }

    /**
     * Returns the paired device ID, or null if not paired.
     */
    fun getDeviceId(context: Context): String? = prefs(context).getDeviceId()

    /**
     * Returns the device credential, or null if not paired.
     */
    fun getCredential(context: Context): String? = prefs(context).getCredential()

    /**
     * Returns true if a device credential has been stored.
     */
    fun isPaired(context: Context): Boolean =
        getDeviceId(context) != null && getCredential(context) != null

    /**
     * Stores the pairing result.
     */
    fun savePairing(context: Context, deviceId: String, credential: String) {
        prefs(context).saveDeviceCredential(deviceId, credential)
        Log.i(TAG, "Device paired: deviceId=$deviceId")
    }

    /**
     * Removes all stored credentials and identity.
     */
    fun clearPairing(context: Context) {
        prefs(context).clearAll()
        Log.i(TAG, "Device unpaired")
    }

    /**
     * Returns the configured server base URL, or the default if unset.
     */
    fun getServerUrl(context: Context): String =
        prefs(context).getServerUrl() ?: DEFAULT_SERVER_URL

    fun setServerUrl(context: Context, url: String) {
        prefs(context).setServerUrl(url)
    }

    fun getSecurePrefs(context: Context): SecurePrefs = prefs(context)

    const val DEFAULT_SERVER_URL = "https://jobradar.example.com"
}
