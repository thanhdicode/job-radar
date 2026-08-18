package com.jobradar.companion.storage

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters

@Database(
    entities = [NotificationEventEntity::class],
    version = 1,
    exportSchema = false,
)
@TypeConverters(Converters::class)
abstract class JobRadarDatabase : RoomDatabase() {

    abstract fun notificationEventDao(): NotificationEventDao

    companion object {
        @Volatile
        private var instance: JobRadarDatabase? = null

        fun create(context: Context): JobRadarDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    JobRadarDatabase::class.java,
                    "jobradar.db",
                )
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { instance = it }
            }
        }
    }
}
