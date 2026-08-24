package com.openjob.companion.storage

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
abstract class OpenJobDatabase : RoomDatabase() {

    abstract fun notificationEventDao(): NotificationEventDao

    companion object {
        @Volatile
        private var instance: OpenJobDatabase? = null

        fun create(context: Context): OpenJobDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    OpenJobDatabase::class.java,
                    "openjob.db",
                )
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { instance = it }
            }
        }
    }
}
