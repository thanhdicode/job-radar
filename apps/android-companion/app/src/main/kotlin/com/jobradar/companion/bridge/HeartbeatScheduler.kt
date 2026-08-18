package com.jobradar.companion.bridge

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * Schedules the periodic [HeartbeatWorker].
 */
object HeartbeatScheduler {

    private const val PERIODIC_WORK = "jobradar_heartbeat"

    /**
     * Schedule a periodic heartbeat every ~6 hours (with flex period).
     * Safe to call multiple times — uses KEEP policy.
     */
    fun schedulePeriodic(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = PeriodicWorkRequestBuilder<HeartbeatWorker>(
            6, TimeUnit.HOURS,
            1, TimeUnit.HOURS, // flex
        )
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PERIODIC_WORK,
            ExistingPeriodicWorkPolicy.KEEP,
            request,
        )
    }
}
