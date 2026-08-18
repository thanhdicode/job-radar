package com.jobradar.companion.ui

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Handles the "open original notification" workflow.
 *
 * Per docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md §13:
 *  - The companion keeps an opaque mapping from notificationRef/eventId to
 *    the still-valid local notification open action.
 *  - A deep-link (jobradar://facebook/open/{opaqueEventId}) invokes the
 *    companion, which looks up the event and invokes the local contentIntent
 *    if still available.
 *  - If the notification has been removed/expired, show a fallback message.
 *
 * Android PendingIntents are local OS state and are NEVER serialized to the
 * server. They are only held in a short-lived in-memory map keyed by eventId.
 */
object NotificationOpenAction {

    private const val TAG = "NotificationOpenAction"

    /**
     * In-memory map of eventId -> PendingIntent, populated when notifications
     * are posted. Cleared when notifications are removed. This is intentionally
     * volatile and device-local.
     */
    private val openIntents = mutableMapOf<String, PendingIntent>()

    /**
     * Register a contentIntent for an event so it can be opened later.
     */
    fun register(eventId: String, contentIntent: PendingIntent?) {
        if (contentIntent == null) return
        synchronized(openIntents) { openIntents[eventId] = contentIntent }
    }

    /**
     * Unregister an event's open intent (e.g. when notification is removed).
     */
    fun unregister(eventId: String) {
        synchronized(openIntents) { openIntents.remove(eventId) }
    }

    /**
     * Attempt to open the original notification for the given event ID.
     *
     * Returns an [OpenResult] indicating what happened.
     */
    fun open(context: Context, eventId: String): OpenResult {
        val intent = synchronized(openIntents) { openIntents[eventId] }
        return if (intent != null) {
            try {
                intent.send()
                Log.i(TAG, "Invoked contentIntent for eventId=$eventId")
                OpenResult.Opened
            } catch (e: PendingIntent.CanceledException) {
                Log.w(TAG, "contentIntent canceled for eventId=$eventId")
                synchronized(openIntents) { openIntents.remove(eventId) }
                OpenResult.Expired
            }
        } else {
            Log.i(TAG, "No live contentIntent for eventId=$eventId (expired or no intent)")
            OpenResult.Expired
        }
    }

    /**
     * Check whether an open action is available for an event without invoking it.
     */
    fun isAvailable(eventId: String): Boolean =
        synchronized(openIntents) { openIntents.containsKey(eventId) }

    /**
     * Fallback: launch the Facebook app's main activity if installed.
     */
    fun openFacebookFallback(context: Context): Boolean {
        return try {
            val pm = context.packageManager
            val intent = pm.getLaunchIntentForPackage("com.facebook.katana")
                ?: pm.getLaunchIntentForPackage("com.facebook.lite")
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
                true
            } else {
                false
            }
        } catch (e: Exception) {
            Log.w(TAG, "Facebook fallback failed", e)
            false
        }
    }

    sealed class OpenResult {
        /** contentIntent was invoked successfully. */
        object Opened : OpenResult()
        /** Notification was removed/expired — no live intent. */
        object Expired : OpenResult()
    }
}
