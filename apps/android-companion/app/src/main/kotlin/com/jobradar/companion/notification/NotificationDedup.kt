package com.jobradar.companion.notification

/**
 * Local deduplication by notification key + payload hash.
 *
 * Keeps a small in-memory ring of recently seen (notificationKey, payloadHash)
 * pairs to suppress duplicate callbacks for the same notification within a
 * short window. Persistent dedup is handled by Room (unique event ID).
 */
class NotificationDedup(private val maxEntries: Int = 512) {

    private val entries = object : LinkedHashMap<String, Long>(maxEntries, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Long>?): Boolean {
            return size > maxEntries
        }
    }

    /**
     * Returns true if this (key, payloadHash) combination has not been seen
     * recently, false if it is a duplicate that should be suppressed.
     */
    fun isNew(payload: NotificationPayload): Boolean {
        val key = dedupKey(payload)
        synchronized(this) {
            val now = System.currentTimeMillis()
            val lastSeen = entries[key]
            if (lastSeen != null && (now - lastSeen) < DEDUP_WINDOW_MS) {
                return false
            }
            entries[key] = now
            return true
        }
    }

    private fun dedupKey(payload: NotificationPayload): String =
        "${payload.notificationKey.orEmpty()}\u0001${payload.payloadHash}"

    companion object {
        private const val DEDUP_WINDOW_MS = 30_000L // 30s
    }
}
