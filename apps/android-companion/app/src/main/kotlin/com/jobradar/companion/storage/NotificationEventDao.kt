package com.jobradar.companion.storage

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface NotificationEventDao {

    /**
     * Insert with ABORT strategy so the unique (deviceId, eventId) index
     * prevents duplicates. Callers should catch the constraint exception
     * to treat re-delivery as a no-op.
     */
    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(entity: NotificationEventEntity): Long

    @Update
    suspend fun update(entity: NotificationEventEntity)

    @Query("SELECT * FROM notification_events WHERE rowId = :rowId")
    suspend fun getByRowId(rowId: Long): NotificationEventEntity?

    @Query("SELECT * FROM notification_events WHERE eventId = :eventId AND deviceId = :deviceId LIMIT 1")
    suspend fun getByEventId(deviceId: String, eventId: String): NotificationEventEntity?

    @Query("SELECT * FROM notification_events WHERE state = :state ORDER BY createdAt ASC LIMIT :limit")
    suspend fun getByState(state: EventState, limit: Int = 50): List<NotificationEventEntity>

    @Query("SELECT * FROM notification_events WHERE state = 'PENDING' ORDER BY createdAt ASC LIMIT :limit")
    suspend fun getPending(limit: Int = 50): List<NotificationEventEntity>

    @Query(
        "UPDATE notification_events SET state = :state, attemptCount = attemptCount + 1, " +
            "lastError = :error, lastAttemptAt = :attemptTime WHERE rowId = :rowId",
    )
    suspend fun markAttempt(rowId: Long, state: EventState, error: String?, attemptTime: Long)

    @Query("UPDATE notification_events SET state = 'SENT', sentAt = :sentAt WHERE rowId = :rowId")
    suspend fun markSent(rowId: Long, sentAt: Long)

    @Query("SELECT COUNT(*) FROM notification_events")
    fun count(): Flow<Int>

    @Query("SELECT MAX(createdAt) FROM notification_events")
    fun lastEventTime(): Flow<Long?>

    @Query("SELECT * FROM notification_events ORDER BY createdAt DESC LIMIT :limit")
    suspend fun getRecent(limit: Int = 20): List<NotificationEventEntity>

    @Query("DELETE FROM notification_events WHERE createdAt < :before AND state != 'PENDING'")
    suspend fun purgeOlderThan(before: Long): Int

    @Query("SELECT COUNT(*) FROM notification_events WHERE state = 'PENDING'")
    suspend fun pendingCount(): Int
}
