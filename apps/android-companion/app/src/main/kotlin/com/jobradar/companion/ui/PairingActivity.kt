package com.jobradar.companion.ui

import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.jobradar.companion.R
import com.jobradar.companion.bridge.BridgeError
import com.jobradar.companion.bridge.DevicePairing
import com.jobradar.companion.security.DeviceIdentity
import com.google.android.material.button.MaterialButton
import com.google.android.material.snackbar.Snackbar
import com.google.android.material.textfield.TextInputEditText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Pairing flow: user enters server URL + pairing code + device name.
 * Exchanges the code for a device credential via the server bridge API.
 */
class PairingActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_pairing)

        val editServerUrl = findViewById<TextInputEditText>(R.id.editServerUrl)
        val editCode = findViewById<TextInputEditText>(R.id.editPairingCode)
        val editName = findViewById<TextInputEditText>(R.id.editDeviceName)
        val btnSubmit = findViewById<MaterialButton>(R.id.btnSubmit)
        val progress = findViewById<View>(R.id.progressPairing)
        val result = findViewById<android.widget.TextView>(R.id.textPairingResult)

        editServerUrl.setText(DeviceIdentity.getServerUrl(this))
        editName.setText(android.os.Build.MODEL)

        btnSubmit.setOnClickListener {
            val serverUrl = editServerUrl.text?.toString()?.trim().orEmpty()
            val code = editCode.text?.toString()?.trim().orEmpty()
            val name = editName.text?.toString()?.trim().orEmpty()

            if (serverUrl.isEmpty() || code.isEmpty()) {
                Snackbar.make(btnSubmit, "Server URL and pairing code are required", Snackbar.LENGTH_LONG).show()
                return@setOnClickListener
            }

            progress.visibility = View.VISIBLE
            btnSubmit.isEnabled = false
            result.text = getString(R.string.pairing_in_progress)

            lifecycleScope.launch {
                val pairing = DevicePairing(this@PairingActivity)
                val outcome = withContext(Dispatchers.IO) {
                    try {
                        pairing.pair(serverUrl, code, name)
                        Result.success(pairing)
                    } catch (e: BridgeError.PairingFailed) {
                        Result.failure(e)
                    } catch (e: BridgeError) {
                        Result.failure(e)
                    } catch (e: Exception) {
                        Result.failure(e)
                    }
                }
                progress.visibility = View.GONE
                btnSubmit.isEnabled = true
                outcome
                    .onSuccess {
                        result.text = getString(R.string.pairing_success)
                        finish()
                    }
                    .onFailure { e ->
                        val msg = when (e) {
                            is BridgeError.PairingFailed -> getString(R.string.pairing_failed, e.code)
                            is BridgeError.HttpError -> getString(R.string.pairing_failed, "HTTP ${e.statusCode}")
                            else -> getString(R.string.pairing_failed, e.message ?: "unknown")
                        }
                        result.text = msg
                    }
            }
        }
    }
}
