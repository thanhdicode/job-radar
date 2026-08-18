# Event Schema and API Contracts

## 1. Connector types

```ts
export type ConnectorType =
  | 'synthetic'
  | 'threads'
  | 'x'
  | 'bluesky'
  | 'mastodon'
  | 'telegram'
  | 'discord'
  | 'facebook_android'
  | 'reddit'
  | 'rss'
  | 'youtube';
```

Do not include blocked connectors in production-enabled config enums until an approved access path exists.

## 2. Raw canonical event

```ts
export interface RawOpportunityEvent {
  schemaVersion: 1;
  connectorType: ConnectorType;
  sourceId: string;
  sourceEventId: string;

  sourcePublishedAt?: string;   // ISO-8601
  connectorReceivedAt: string;  // UTC ISO-8601

  author?: {
    platformId?: string;
    username?: string;
    displayName?: string;
  };

  community?: {
    platformId?: string;
    name?: string;
    kind?: 'group'|'channel'|'server'|'instance'|'feed'|'unknown';
  };

  content: {
    textOriginal: string;
    title?: string;
    languageHint?: string;
    canonicalUrl?: string;
    openAction?: ExternalOpenAction;
  };

  platform: {
    rawType?: string;
    queryTags?: string[];
    parserVersion: string;
  };

  rawPayload?: unknown;
}
```

## 3. Truthful open-action model

Not every source has a URL.

```ts
export type ExternalOpenAction =
  | { kind: 'url'; url: string }
  | {
      kind: 'android_notification';
      deviceId: string;
      notificationRef: string;
    }
  | { kind: 'none'; reasonCode: string };
```

Never synthesize a Facebook URL when only a notification reference exists.

## 4. Normalized observation

```ts
export interface NormalizedObservation {
  observationId: string;
  sourceId: string;
  sourceEventId: string;
  connectorType: ConnectorType;

  textOriginal: string;
  textNormalized: string;
  textSearch: string;

  urls: string[];
  phones: string[];
  handles: string[];

  sourcePublishedAt?: Date;
  connectorReceivedAt: Date;

  fingerprintExact: string;
  fingerprintNear: string;

  author?: Record<string, string>;
  community?: Record<string, string>;
  openAction: ExternalOpenAction;
  metadata: Record<string, unknown>;
}
```

## 5. FastScore result

```ts
export interface FastScoreResult {
  scoringVersion: string;
  relevanceScore: number;
  freshnessScore: number;
  total: number;
  band: 'CRITICAL'|'HOT'|'REVIEW'|'STORE_ONLY';
  suppressed: boolean;
  suppressionReasons: string[];
  categories: Array<{
    category: string;
    awarded: number;
    max: number;
    matchedTerms: string[];
    evidence: string[];
  }>;
}
```

## 6. Connector health

```ts
export interface ConnectorHealth {
  state:
    | 'DISABLED'
    | 'STARTING'
    | 'RUNNING'
    | 'DEGRADED'
    | 'RATE_LIMITED'
    | 'AUTH_REQUIRED'
    | 'FAILED'
    | 'STOPPED';

  sourceId: string;
  lastEventAt?: string;
  lastSuccessAt?: string;
  lastErrorAt?: string;
  retryAt?: string;
  reasonCode?: string;
  safeMessage?: string;
  lagSeconds?: number;
}
```

## 7. API prefix

All control-plane endpoints under `/api/v1`.

### Health
- `GET /health/live`
- `GET /health/ready`
- `GET /metrics` — network/auth restricted in production.

### Sources
- `GET /api/v1/sources`
- `POST /api/v1/sources`
- `GET /api/v1/sources/:id`
- `PATCH /api/v1/sources/:id`
- `POST /api/v1/sources/:id/test`
- `POST /api/v1/sources/:id/enable`
- `POST /api/v1/sources/:id/disable`

Credential read APIs return metadata only: scopes, expiry, last rotation/status—never token/secret value.

### Keyword packs
- `GET /api/v1/keyword-packs`
- `POST /api/v1/keyword-packs`
- `PUT /api/v1/keyword-packs/:id`
- `POST /api/v1/keyword-packs/:id/validate`
- `POST /api/v1/keyword-packs/:id/activate`

Activation creates an immutable version.

### Opportunities
- `GET /api/v1/opportunities`
- `GET /api/v1/opportunities/:id`
- `POST /api/v1/opportunities/:id/feedback`
- `POST /api/v1/opportunities/:id/status`
- `POST /api/v1/opportunities/:id/outcome`

List filters:
`band`, `status`, `source`, `community`, `q`, `from`, `to`, `saved`.

### Reply templates
CRUD + preview. Preview never posts to a social platform.

### Android bridge
- `POST /bridge/v1/devices/pair`
- `POST /bridge/v1/devices/:id/heartbeat`
- `POST /bridge/v1/notifications`
- `POST /bridge/v1/devices/:id/revoke` from authenticated control plane.

### Telegram webhook
`POST /webhooks/telegram/<unguessable-path>` and validate configured Telegram secret token/header.

## 8. Android minimized notification request

```json
{
  "schemaVersion": 1,
  "deviceId": "uuid",
  "eventId": "uuidv7",
  "occurredAt": "2026-08-11T09:00:00Z",
  "packageName": "com.facebook.katana",
  "notificationRef": "opaque-local-reference",
  "postedAtEpochMs": 1786438800000,
  "title": "Group title if exposed",
  "text": "Cần người làm website...",
  "bigText": "optional",
  "subText": "optional",
  "category": "social",
  "hasContentIntent": true,
  "payloadHash": "sha256:...",
  "nonce": "random"
}
```

Do not upload an arbitrary Android extras bundle.

## 9. Error response

```json
{
  "error": {
    "code": "CONFIG_INVALID",
    "message": "Safe actionable message",
    "requestId": "uuid",
    "details": []
  }
}
```

No stack trace or secret in production response.

## 10. Versioning rules

- breaking HTTP API -> `/api/v2`;
- event schema -> `schemaVersion`;
- source parser -> `parserVersion`;
- score -> `scoringVersion`;
- keyword pack -> integer/semantic version;
- Telegram template -> template version;
- enrichment -> provider/model/config version stored with result.
