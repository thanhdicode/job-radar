# JobRadar Android Companion

Native Kotlin Android app that captures Facebook notifications via Android's
`NotificationListenerService` and forwards them to the JobRadar server bridge API.

This is **not** a Facebook scraper. It uses Android's documented Notification
Listener capability on the owner's own phone after explicit user-granted
Notification Access. See `docs/03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md`.

## Build

Requirements:
- Android Studio (or standalone Android SDK with JDK 17)
- Android Gradle Plugin 8.5+, Kotlin 1.9.24

```sh
cd apps/android-companion
./gradlew assembleDebug
```

The debug APK is output to `app/build/outputs/apk/debug/`.

> The app is **not** built by the monorepo root build system. It must be built
> with the Android Gradle wrapper from this directory. No Android SDK is
> required to read or review the source.

## Setup

### 1. Install the app

```sh
./gradlew installDebug   # if a device/emulator is connected
```

### 2. Grant Notification Access

Open the app → tap **Enable Notification Access** → enable **JobRadar Facebook
Bridge** in the system settings. This grants the `NotificationListenerService`
permission to receive notification callbacks.

### 3. Pair with the server

1. In the JobRadar dashboard, generate a single-use Android pairing code.
2. In the app, tap **Pair with Server**.
3. Enter the server URL, the pairing code, and a device name.
4. The app exchanges the code for a per-device credential, stored in the
   Android Keystore-backed EncryptedSharedPreferences.

Once paired, the app begins capturing Facebook notifications and uploading
them to the server.

### 4. Verify capability

The diagnostic screen shows the current **capability level**:
- `FB_DISABLED` — notification access not granted or not paired.
- `FB_ALERT_ONLY` — only alert presence detected.
- `FB_OPEN_NOTIFICATION` — notification has a usable contentIntent.
- `FB_FULL_LINK` — a legitimate canonical URL is available (rare).

The level can be overridden in Settings after the FB-0 feasibility spike.

## Privacy

- **Package allowlist**: Only `com.facebook.katana` and `com.facebook.lite`
  are processed. All other app notifications are discarded **before** any
  field extraction or storage.
- **Data minimization**: Only approved text/structural fields are extracted
  (title, text, bigText, subText, summaryText, category, groupKey, channelId,
  flags, intent presence, extras **key names only** — never extras values).
- **No PendingIntent serialization**: Android `PendingIntent` objects are
  local OS state and are never serialized or uploaded. Only their presence
  (`hasContentIntent`/`hasDeleteIntent`) is recorded.
- **No arbitrary extras**: The extras bundle is reduced to key names only.
- **Encrypted storage**: The device credential is stored using
  `EncryptedSharedPreferences` backed by the Android Keystore (AES-256 GCM).
- **Log redaction**: Personal information (notification text/title) is
  redacted in debug logs by default. Toggle in Settings.
- **Short retention**: Local SQLite storage uses a configurable retention
  window (default 72 hours). Sent/failed events are purged after expiry.
- **Owner controls**: The owner can revoke Notification Access at any time,
  unpair the device (removing the stored credential), or pause the listener.
- **TLS only**: All communication is HTTPS. Cleartext traffic is disabled.

## Architecture

```
Facebook notification
  → Android OS
  → FacebookNotificationListener (NotificationListenerService)
  → package filter FIRST (com.facebook.katana / com.facebook.lite only)
  → NotificationParser (extracts only approved fields)
  → NotificationDedup (in-memory key + payload hash)
  → Room/SQLite (pending record, idempotent by eventId)
  → WorkManager UploadWorker (immediate + retry with backoff)
  → BridgeTransport (HTTPS POST /api/android/events)
  → JobRadar server bridge → opportunity engine → Telegram
```

### Module layout

| Module | Responsibility |
|--------|---------------|
| `notification/` | `FacebookNotificationListener`, `NotificationParser`, `NotificationDedup`, `NotificationPayload` |
| `bridge/` | `BridgeTransport` (HTTPS), `DevicePairing`, `DeviceAuthHeaders`, `UploadWorker`, `HeartbeatWorker`, `HeartbeatService` |
| `security/` | `SecurePrefs` (Keystore-backed EncryptedSharedPreferences), `DeviceIdentity`, `NonceGenerator`, `LogRedactor` |
| `storage/` | `JobRadarDatabase` (Room), `NotificationEventDao`, `NotificationEventEntity`, `Converters` |
| `diagnostics/` | `CapabilityEvaluator`, `CapabilityLevel` |
| `ui/` | `DiagnosticActivity`, `PairingActivity`, `SettingsActivity`, `NotificationOpenActivity`, `NotificationOpenAction` |

### Key design decisions

**Stable event ID**: `SHA256(deviceId + notificationKey + postTime)` —
deterministic so re-delivery of the same notification produces the same ID,
enabling server-side idempotency.

**Local dedup**: In-memory ring of `(notificationKey, payloadHash)` pairs with
a 30-second window suppresses duplicate `onNotificationPosted` callbacks.
Persistent dedup is handled by Room's unique `(deviceId, eventId)` index.

**Open action**: The companion keeps an in-memory map of
`eventId → PendingIntent` (populated on post, cleared on removal). A deep link
`jobradar://facebook/open/{opaqueEventId}` invokes the local contentIntent if
still available; otherwise shows "original notification no longer available"
or falls back to opening the Facebook app. PendingIntents are never serialized.

**Heartbeat**: A periodic `WorkManager` job (every ~6 hours) sends app version,
Android version, device model, capability level, and pending event count to
`POST /api/android/heartbeat`. An on-demand foreground `HeartbeatService` is
available for immediate heartbeats.

**Retry**: `UploadWorker` uses exponential backoff. HTTP 4xx errors (except
429) mark events as FAILED (non-retryable). Network/timeout/5xx errors keep
events PENDING for retry.

### Dependencies

- Kotlin + Coroutines
- AndroidX (core, appcompat, lifecycle, work, room, datastore, security-crypto)
- Material Components
- OkHttp (HTTPS transport)
- kotlinx.serialization (JSON)
- KSP (Room compiler)

No React Native, Flutter, or heavy frameworks. Minimal dependency footprint.
