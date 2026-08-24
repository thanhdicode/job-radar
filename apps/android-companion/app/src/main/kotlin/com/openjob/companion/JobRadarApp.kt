package com.openjob.companion

import android.app.Application
import android.util.Log
import androidx.work.Configuration
import androidx.work.WorkManager
import com.openjob.companion.bridge.HeartbeatScheduler
import com.openjob.companion.storage.OpenJobDatabase
import com.openjob.companion.storage.NotificationEventDao

/**
 * Application entry point. Initializes WorkManager with a custom Configuration
 * so that workers can access the database and transport via [ServiceLocator].
 */
class OpenJobApp : Application(), Configuration.Provider {

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "OpenJob companion starting (version=${BuildConfig.VERSION_NAME})")
        ServiceLocator.init(this)
        HeartbeatScheduler.schedulePeriodic(this)
    }

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setMinimumLoggingLevel(Log.INFO)
            .build()

    companion object {
        private const val TAG = "OpenJobApp"
    }
}

/**
 * Lightweight service locator providing singletons without a full DI framework.
 * Initialized once in [OpenJobApp.onCreate].
 */
object ServiceLocator {
    lateinit var database: OpenJobDatabase
        private set
    lateinit var eventDao: NotificationEventDao
        private set

    fun init(app: Application) {
        if (this::database.isInitialized) return
        database = OpenJobDatabase.create(app)
        eventDao = database.notificationEventDao()
        // Ensure WorkManager is initialized via the Application provider.
        WorkManager.initialize(app, (app as Configuration.Provider).workManagerConfiguration)
    }
}
