package com.jobradar.companion.bridge

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.jobradar.companion.ServiceLocator
import com.jobradar.companion.bridge.dto.NotificationEventDto
import com.jobradar.companion.security.NonceGenerator
import com.jobradar.companion.storage.EventState

/**
 * WorkManager worker that uploads pending notification events to the server.
 *
 * Retries with exponential backoff. Events that fail permanently after
 * [MAX_ATTEMPTS] are marked FAILED and retained for diagnostics.
 */
class UploadWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {

    private val transport = BridgeTransport(context)

    override suspend fun doWork(): Result {
        val dao = ServiceLocator.eventDao
        val pending = try {
            dao.getPending(limit = BATCH_SIZE)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to load pending events", e)
            return Result.retry()
        }

        if (pending.isEmpty()) {
            Log.d(TAG, "No pending events to upload")
            return Result.success()
        }

        var allOk = true
        for (entity in pending) {
            val dto = NotificationEventDto(
                eventId = entity.eventId,
                packageName = entity.packageName,
                notificationKey = entity.notificationKey,
                postTime = entity.postTime,
                title = entity.title,
                text = entity.text,
                bigText = entity.bigText,
                subText = entity.subText,
                summaryText = entity.summaryText,
                category = entity.category,
                groupKey = entity.groupKey,
                channelId = entity.channelId,
                isGroupSummary = entity.isGroupSummary,
                hasContentIntent = entity.hasContentIntent,
                hasDeleteIntent = entity.hasDeleteIntent,
                extrasKeys = entity.extrasKeys,
                payloadHash = entity.payloadHash,
                nonce = NonceGenerator.generate(),
                occurredAt = entity.createdAt,
            )

            try {
                transport.sendEvent(dto)
                dao.markSent(entity.rowId, System.currentTimeMillis())
                Log.i(TAG, "Uploaded eventId=${entity.eventId}")
            } catch (e: BridgeError.HttpError) {
                // 4xx (except 429) are not retryable — mark failed.
                val retryable = e.statusCode == 429 || e.statusCode >= 500
                val newState = if (retryable) EventState.PENDING else EventState.FAILED
                dao.markAttempt(entity.rowId, newState, "${e.code}: ${e.serverMessage}", System.currentTimeMillis())
                if (!retryable) {
                    Log.w(TAG, "Non-retryable HTTP ${e.statusCode} for eventId=${entity.eventId}: ${e.code}")
                } else {
                    allOk = false
                }
            } catch (e: BridgeError) {
                // Network/timeout/not-paired — retryable.
                dao.markAttempt(entity.rowId, EventState.PENDING, e.message ?: "transport error", System.currentTimeMillis())
                allOk = false
                Log.w(TAG, "Retryable error for eventId=${entity.eventId}: ${e.message}")
            } catch (e: Exception) {
                dao.markAttempt(entity.rowId, EventState.PENDING, e.message ?: "unknown", System.currentTimeMillis())
                allOk = false
                Log.e(TAG, "Unexpected error for eventId=${entity.eventId}", e)
            }
        }

        return if (allOk) Result.success() else Result.retry()
    }

    companion object {
        private const val TAG = "UploadWorker"
        private const val BATCH_SIZE = 25
        const val MAX_ATTEMPTS = 10
    }
}
