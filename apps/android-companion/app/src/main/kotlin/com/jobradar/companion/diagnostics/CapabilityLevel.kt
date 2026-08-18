package com.jobradar.companion.diagnostics

/**
 * Notification capability levels (must match server enum in bridge-schemas.ts).
 *
 * @see docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md §7
 */
enum class CapabilityLevel {
    /** Notification access not granted or Facebook notifications disabled. */
    FB_DISABLED,

    /** Only alert presence detected — no usable text or open action. */
    FB_ALERT_ONLY,

    /** Notification has a contentIntent that can reopen Facebook context. */
    FB_OPEN_NOTIFICATION,

    /** A legitimate canonical URL is available (rare/unproven). */
    FB_FULL_LINK,
}
