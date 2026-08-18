package com.jobradar.companion.ui

import android.os.Bundle
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.jobradar.companion.R
import com.jobradar.companion.bridge.DevicePairing
import com.jobradar.companion.security.DeviceIdentity
import com.google.android.material.button.MaterialButton
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.snackbar.Snackbar
import com.google.android.material.textfield.TextInputEditText

/**
 * Settings: server URL, local retention, log redaction toggle, unpair.
 */
class SettingsActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)

        val prefs = DeviceIdentity.getSecurePrefs(this)
        val editServerUrl = findViewById<TextInputEditText>(R.id.editServerUrl)
        val editRetention = findViewById<TextInputEditText>(R.id.editRetention)
        val switchRedact = findViewById<MaterialSwitch>(R.id.switchRedactLogs)
        val btnSave = findViewById<MaterialButton>(R.id.btnSave)
        val btnUnpair = findViewById<MaterialButton>(R.id.btnUnpair)
        val textMsg = findViewById<android.widget.TextView>(R.id.textSettingsMessage)

        editServerUrl.setText(DeviceIdentity.getServerUrl(this))
        editRetention.setText(prefs.getRetentionHours().toString())
        switchRedact.isChecked = prefs.shouldRedactLogs()

        btnSave.setOnClickListener {
            val url = editServerUrl.text?.toString()?.trim().orEmpty()
            val retention = editRetention.text?.toString()?.trim()?.toIntOrNull() ?: 72
            if (url.isNotEmpty()) DeviceIdentity.setServerUrl(this, url)
            prefs.setRetentionHours(retention.coerceIn(1, 720))
            prefs.setRedactLogs(switchRedact.isChecked)
            textMsg.text = getString(R.string.settings_saved)
        }

        btnUnpair.setOnClickListener {
            if (!DeviceIdentity.isPaired(this)) {
                textMsg.text = getString(R.string.diag_not_paired)
                return@setOnClickListener
            }
            AlertDialog.Builder(this)
                .setTitle(R.string.settings_unpair)
                .setMessage(R.string.settings_unpair_confirm)
                .setPositiveButton(R.string.settings_unpair) { _, _ ->
                    DevicePairing(this).unpair()
                    textMsg.text = "Device unpaired."
                }
                .setNegativeButton(android.R.string.cancel, null)
                .show()
        }
    }
}
