package com.openjob.companion.bridge

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.openjob.companion.BuildConfig
import com.openjob.companion.ServiceLocator
import com.openjob.companion.bridge.dto.HeartbeatRequest
import com.openjob.companion.diagnostics.CapabilityEvaluator
import com.openjob.companion.security.DeviceIdentity

/**
 * Periodic WorkManager worker that sends a heartbeat to the server.
 * Includes app version, Android version, device model, capability level,
 * and pending event count.
 */
class HeartbeatWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {

    private val transport = BridgeTransport(context)

    override suspend fun doWork(): Result {
        if (!DeviceIdentity.isPaired(applicationContext)) {
            Log.d(TAG, "Not paired — skipping heartbeat")
            return Result.success()
        }
        val pendingCount = try {
            ServiceLocator.eventDao.pendingCount()
        } catch (e: Exception) {
            0
        }
        val request = HeartbeatRequest(
            appVersion = BuildConfig.VERSION_NAME,
            androidVersion = Build.VERSION.RELEASE,
            deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
            capabilityLevel = CapabilityEvaluator.evaluate(applicationContext).name,
            pendingEventCount = pendingCount,
        )
        return try {
            transport.heartbeat(request)
            Log.i(TAG, "Heartbeat sent (pending=$pendingCount)")
            Result.success()
        } catch (e: BridgeError) {
            Log.w(TAG, "Heartbeat failed (will retry): ${e.message}")
            Result.retry()
        } catch (e: Exception) {
            Log.e(TAG, "Heartbeat unexpected error", e)
            Result.retry()
        }
    }

    companion object {
        private const val TAG = "HeartbeatWorker"
    }
}
