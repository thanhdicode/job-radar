package com.jobradar.companion

import android.app.Application
import android.util.Log
import androidx.work.Configuration
import androidx.work.WorkManager
import com.jobradar.companion.bridge.HeartbeatScheduler
import com.jobradar.companion.storage.JobRadarDatabase
import com.jobradar.companion.storage.NotificationEventDao

/**
 * Application entry point. Initializes WorkManager with a custom Configuration
 * so that workers can access the database and transport via [ServiceLocator].
 */
class JobRadarApp : Application(), Configuration.Provider {

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "JobRadar companion starting (version=${BuildConfig.VERSION_NAME})")
        ServiceLocator.init(this)
        HeartbeatScheduler.schedulePeriodic(this)
    }

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setMinimumLoggingLevel(Log.INFO)
            .build()

    companion object {
        private const val TAG = "JobRadarApp"
    }
}

/**
 * Lightweight service locator providing singletons without a full DI framework.
 * Initialized once in [JobRadarApp.onCreate].
 */
object ServiceLocator {
    lateinit var database: JobRadarDatabase
        private set
    lateinit var eventDao: NotificationEventDao
        private set

    fun init(app: Application) {
        if (this::database.isInitialized) return
        database = JobRadarDatabase.create(app)
        eventDao = database.notificationEventDao()
        // Ensure WorkManager is initialized via the Application provider.
        WorkManager.initialize(app, (app as Configuration.Provider).workManagerConfiguration)
    }
}
