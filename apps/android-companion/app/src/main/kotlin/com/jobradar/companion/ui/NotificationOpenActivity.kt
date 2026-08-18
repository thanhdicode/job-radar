package com.jobradar.companion.ui

import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.jobradar.companion.R
import com.jobradar.companion.security.DeviceIdentity
import com.jobradar.companion.ServiceLocator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Deep-link handler for jobradar://facebook/open/{opaqueEventId}.
 *
 * Per docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md §13:
 *  - Looks up the opaque event ID in local storage.
 *  - Invokes the local contentIntent if still available (in-memory map).
 *  - Shows "original notification no longer available" if expired.
 *  - Falls back to opening the Facebook app if possible.
 *
 * PendingIntents are local OS state and are never serialized to the server.
 */
class NotificationOpenActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_notification_open)

        val eventId = extractEventId(intent?.data?.path.orEmpty())
        Log.i(TAG, "Open request for eventId=$eventId")

        if (eventId.isEmpty()) {
            showStatus(getString(R.string.open_not_found))
            return
        }

        // Verify the event exists locally and belongs to this device.
        val deviceId = DeviceIdentity.getDeviceId(this)
        if (deviceId == null) {
            showStatus(getString(R.string.open_not_found))
            return
        }

        val progress = findViewById<View>(R.id.progressOpen)
        progress.visibility = View.VISIBLE

        lifecycleScope.launch {
            val entity = withContext(Dispatchers.IO) {
                ServiceLocator.eventDao.getByEventId(deviceId, eventId)
            }
            progress.visibility = View.GONE

            if (entity == null) {
                showStatus(getString(R.string.open_not_found))
                return@launch
            }

            if (!entity.hasContentIntent) {
                showStatus(getString(R.string.open_no_intent))
                return@launch
            }

            val result = NotificationOpenAction.open(this@NotificationOpenActivity, eventId)
            when (result) {
                NotificationOpenAction.OpenResult.Opened -> {
                    finish() // contentIntent launched another activity
                }
                NotificationOpenAction.OpenResult.Expired -> {
                    // Try Facebook fallback, otherwise show expired message.
                    val fallbackOk = NotificationOpenAction.openFacebookFallback(this@NotificationOpenActivity)
                    if (!fallbackOk) {
                        showStatus(getString(R.string.open_expired))
                    } else {
                        finish()
                    }
                }
            }
        }
    }

    /**
     * Extract the opaque event ID from the path: /open/{eventId}
     */
    private fun extractEventId(path: String): String {
        val trimmed = path.trimEnd('/')
        val idx = trimmed.lastIndexOf('/')
        return if (idx >= 0 && idx < trimmed.length - 1) trimmed.substring(idx + 1) else ""
    }

    private fun showStatus(message: String) {
        val text = findViewById<TextView>(R.id.textOpenStatus)
        text.text = message
        text.visibility = View.VISIBLE
        // Auto-finish after showing the message briefly.
        text.postDelayed({ finish() }, 3000)
    }

    companion object {
        private const val TAG = "NotificationOpenActivity"
    }
}
