package com.jobradar.companion.security

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.security.KeyStore

/**
 * EncryptedSharedPreferences backed by the Android Keystore.
 *
 * Stores the device credential, device ID, and server URL. The master key is
 * an AES-256 GCM key generated inside the hardware-backed Keystore (when
 * available) so the credential is never stored in plaintext on disk.
 */
class SecurePrefs(context: Context) {

    private val prefs: SharedPreferences? = try {
        val masterKey = MasterKey.Builder(context, MASTER_KEY_ALIAS)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .setUserAuthenticationRequired(false)
            .build()
        EncryptedSharedPreferences.create(
            context,
            PREFS_FILE,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    } catch (e: Exception) {
        Log.e(TAG, "Failed to create EncryptedSharedPreferences — attempting keystore reset", e)
        resetKeystore()
        try {
            val masterKey = MasterKey.Builder(context, MASTER_KEY_ALIAS)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .setUserAuthenticationRequired(false)
                .build()
            EncryptedSharedPreferences.create(
                context,
                PREFS_FILE,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        } catch (e2: Exception) {
            Log.e(TAG, "EncryptedSharedPreferences unavailable after keystore reset", e2)
            null
        }
    }

    fun saveDeviceCredential(deviceId: String, credential: String) {
        prefs?.edit()?.apply {
            putString(KEY_DEVICE_ID, deviceId)
            putString(KEY_CREDENTIAL, credential)
            apply()
        }
    }

    fun getDeviceId(): String? = prefs?.getString(KEY_DEVICE_ID, null)

    fun getCredential(): String? = prefs?.getString(KEY_CREDENTIAL, null)

    fun setServerUrl(url: String) {
        prefs?.edit()?.putString(KEY_SERVER_URL, url)?.apply()
    }

    fun getServerUrl(): String? = prefs?.getString(KEY_SERVER_URL, null)

    fun setCapabilityLevel(level: String) {
        prefs?.edit()?.putString(KEY_CAPABILITY, level)?.apply()
    }

    fun getCapabilityLevel(): String? = prefs?.getString(KEY_CAPABILITY, null)

    fun setRetentionHours(hours: Int) {
        prefs?.edit()?.putInt(KEY_RETENTION, hours)?.apply()
    }

    fun getRetentionHours(): Int = prefs?.getInt(KEY_RETENTION, DEFAULT_RETENTION) ?: DEFAULT_RETENTION

    fun setRedactLogs(redact: Boolean) {
        prefs?.edit()?.putBoolean(KEY_REDACT, redact)?.apply()
    }

    fun shouldRedactLogs(): Boolean = prefs?.getBoolean(KEY_REDACT, true) ?: true

    fun clearAll() {
        prefs?.edit()?.clear()?.apply()
    }

    fun isAvailable(): Boolean = prefs != null

    private fun resetKeystore() {
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(MASTER_KEY_ALIAS)) {
                keyStore.deleteEntry(MASTER_KEY_ALIAS)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not reset keystore alias", e)
        }
    }

    companion object {
        private const val TAG = "SecurePrefs"
        private const val PREFS_FILE = "jobradar_secure_prefs"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val MASTER_KEY_ALIAS = "jobradar_master_v1"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_CREDENTIAL = "device_credential"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_CAPABILITY = "capability_level"
        private const val KEY_RETENTION = "retention_hours"
        private const val KEY_REDACT = "redact_logs"
        private const val DEFAULT_RETENTION = 72
    }
}
