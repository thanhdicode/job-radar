package com.jobradar.companion.ui

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.text.format.DateUtils
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.jobradar.companion.R
import com.jobradar.companion.diagnostics.CapabilityEvaluator
import com.jobradar.companion.security.DeviceIdentity
import com.jobradar.companion.security.LogRedactor
import com.jobradar.companion.ServiceLocator
import com.jobradar.companion.notification.FacebookPackages
import com.jobradar.companion.notification.NotificationPayload
import com.jobradar.companion.bridge.UploadScheduler
import com.jobradar.companion.storage.NotificationEventEntity
import com.google.android.material.button.MaterialButton
import com.google.android.material.snackbar.Snackbar
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Main diagnostic UI.
 *
 * Shows:
 *  - Pairing status and device ID
 *  - Capability level
 *  - Notification access (listener) status
 *  - Notification count and last event time
 *  - Captured notification fields (redacted in logs)
 *  - Buttons: enable listener, pair, test upload, settings
 */
class DiagnosticActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_diagnostic)

        findViewById<MaterialButton>(R.id.btnEnableListener).setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        findViewById<MaterialButton>(R.id.btnPair).setOnClickListener {
            startActivity(Intent(this, PairingActivity::class.java))
        }

        findViewById<MaterialButton>(R.id.btnTestUpload).setOnClickListener {
            sendTestEvent()
        }

        findViewById<MaterialButton>(R.id.btnSettings).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    private fun refreshStatus() {
        val paired = DeviceIdentity.isPaired(this)
        val deviceId = DeviceIdentity.getDeviceId(this)
        val capability = CapabilityEvaluator.evaluate(this)
        val listenerEnabled = CapabilityEvaluator.isNotificationListenerEnabled(this)

        findViewById<android.widget.TextView>(R.id.textPairingStatus).text =
            getString(R.string.diag_pairing_status) + ": " +
                if (paired) getString(R.string.diag_paired) else getString(R.string.diag_not_paired)

        findViewById<android.widget.TextView>(R.id.textDeviceId).text =
            getString(R.string.diag_device_id) + ": " + (deviceId ?: "—")

        findViewById<android.widget.TextView>(R.id.textCapability).text =
            getString(R.string.diag_capability) + ": " + capability.name

        val listenerView = findViewById<android.widget.TextView>(R.id.textListenerStatus)
        if (listenerEnabled) {
            listenerView.text = getString(R.string.diag_listener_enabled)
            listenerView.setTextColor(getColor(R.color.status_ok))
        } else {
            listenerView.text = getString(R.string.diag_listener_disabled)
            listenerView.setTextColor(getColor(R.color.status_error))
        }

        // Stats from Room
        lifecycleScope.launch {
            val count = ServiceLocator.eventDao.count()
            val lastTime = ServiceLocator.eventDao.lastEventTime()
            val recent = ServiceLocator.eventDao.getRecent(limit = 5)

            findViewById<android.widget.TextView>(R.id.textNotificationCount).text =
                getString(R.string.diag_notification_count) + ": " + count

            findViewById<android.widget.TextView>(R.id.textLastEvent).text =
                getString(R.string.diag_last_event) + ": " +
                    (lastTime?.let { DateUtils.getRelativeTimeSpanString(it) }
                        ?: getString(R.string.diag_never))

            findViewById<android.widget.TextView>(R.id.textCapturedFields).text =
                formatCaptured(recent)
        }
    }

    private fun formatCaptured(events: List<NotificationEventEntity>): String {
        if (events.isEmpty()) return getString(R.string.diag_no_notifications)
        val redact = DeviceIdentity.getSecurePrefs(this).shouldRedactLogs()
        return events.joinToString("\n\n") { e ->
            buildString {
                append("eventId: ${e.eventId.take(16)}…\n")
                append("pkg: ${e.packageName}\n")
                append("key: ${e.notificationKey?.take(40) ?: "—"}\n")
                append("postTime: ${e.postTime}\n")
                append("title: ${LogRedactor.redact(e.title, redact)}\n")
                append("text: ${LogRedactor.redact(e.text, redact)}\n")
                append("bigText: ${LogRedactor.redact(e.bigText, redact)}\n")
                append("subText: ${LogRedactor.redact(e.subText, redact)}\n")
                append("summaryText: ${LogRedactor.redact(e.summaryText, redact)}\n")
                append("category: ${e.category ?: "—"}\n")
                append("groupKey: ${e.groupKey ?: "—"}\n")
                append("channelId: ${e.channelId ?: "—"}\n")
                append("isGroupSummary: ${e.isGroupSummary}\n")
                append("hasContentIntent: ${e.hasContentIntent}\n")
                append("hasDeleteIntent: ${e.hasDeleteIntent}\n")
                append("extrasKeys: ${e.extrasKeys.take(8)}\n")
                append("state: ${e.state}")
            }
        }
    }

    /**
     * Create and upload a synthetic test event for verifying the bridge pipeline.
     */
    private fun sendTestEvent() {
        if (!DeviceIdentity.isPaired(this)) {
            Snackbar.make(findViewById(R.id.btnTestUpload), getString(R.string.diag_not_paired), Snackbar.LENGTH_LONG).show()
            return
        }
        val deviceId = DeviceIdentity.getDeviceId(this) ?: return
        val now = System.currentTimeMillis()
        val testPayload = NotificationPayload(
            packageName = FacebookPackages.KATANA,
            notificationKey = "test|com.facebook.katana|${now}",
            postTime = now,
            title = "Test Notification",
            text = "This is a synthetic test event from JobRadar companion.",
            bigText = null,
            subText = null,
            summaryText = null,
            category = "social",
            groupKey = null,
            channelId = "test_channel",
            isGroupSummary = false,
            hasContentIntent = false,
            hasDeleteIntent = false,
            extrasKeys = listOf("test.extra"),
        )
        val eventId = testPayload.eventId(deviceId)

        lifecycleScope.launch {
            val entity = NotificationEventEntity.fromPayload(eventId, deviceId, testPayload)
            try {
                withContext(Dispatchers.IO) {
                    ServiceLocator.eventDao.insert(entity)
                    UploadScheduler.enqueueImmediate(this@DiagnosticActivity)
                }
                Snackbar.make(findViewById(R.id.btnTestUpload), "Test event queued for upload", Snackbar.LENGTH_SHORT).show()
                refreshStatus()
            } catch (e: Exception) {
                Snackbar.make(findViewById(R.id.btnTestUpload), "Failed: ${e.message}", Snackbar.LENGTH_LONG).show()
            }
        }
    }
}
