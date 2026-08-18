# PostgreSQL 18 Data Model

PostgreSQL is authoritative. Use explicit migrations in git and `timestamptz` UTC.

## 1. Core principles

- one external observation is uniquely identified by source + source event ID;
- one canonical opportunity can contain many observations;
- score history is immutable/versioned;
- notification intent exists before network send;
- feedback/status/outcome history is auditable;
- raw payload retention is short and configurable;
- secrets are never serialized in normal DTOs.

## 2. `workspaces`

MVP seeds one workspace.

```text
id uuid PK
name text NOT NULL
timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh'
created_at timestamptz NOT NULL
updated_at timestamptz NOT NULL
```

## 3. `users` / `workspace_members`

`users`:
- id;
- email (`citext`, unique);
- password_hash nullable according to auth mode;
- role OWNER/ADMIN/VIEWER;
- disabled_at;
- timestamps.

No public sign-up MVP.

`workspace_members`: unique workspace/user.

## 4. `sources`

```text
id uuid PK
workspace_id uuid FK
connector_type text NOT NULL
name text NOT NULL
enabled boolean NOT NULL DEFAULT false
status text NOT NULL
config_json jsonb NOT NULL DEFAULT '{}'
access_basis text NOT NULL
access_reviewed_at timestamptz
terms_url text
last_event_at timestamptz
last_success_at timestamptz
last_error_at timestamptz
created_at / updated_at
```

`access_basis` examples:
- `official_api`
- `official_stream`
- `authorized_bot`
- `owner_device_notification`
- `approved_public_feed`
- `approved_public_crawl`

Index `(workspace_id, enabled, connector_type)`.

## 5. `source_credentials`

```text
id uuid PK
source_id uuid UNIQUE FK
secret_ref text NULL
encrypted_blob bytea NULL
key_version text NULL
scopes text[] NULL
expires_at timestamptz NULL
last_rotated_at timestamptz NULL
created_at / updated_at
```

Application serializers must never include encrypted/token data.

## 6. `connector_checkpoints`

```text
source_id uuid PK
checkpoint_version int NOT NULL
cursor text NULL
high_water_timestamp timestamptz NULL
state_json jsonb NOT NULL DEFAULT '{}'
updated_at timestamptz NOT NULL
```

A connector updates checkpoint only after safe event handoff semantics are met.

## 7. Rules

### `keyword_packs`
- id/workspace;
- logical name;
- language;
- version;
- DRAFT/ACTIVE/ARCHIVED;
- alert threshold;
- scoring mode;
- timestamps.

### `keyword_terms`
- pack ID;
- category;
- original term;
- normalized term;
- match mode EXACT/PHRASE/TOKEN/REGEX;
- polarity POSITIVE/NEGATIVE/HARD_NEGATIVE;
- optional weight override;
- enabled;
- notes.

Regex activation requires safety validation.

### `source_priors`
- source/community key;
- sample_count;
- relevant_count;
- contacted_count;
- won_count;
- smoothed prior value;
- updated_at.

Priors cannot create buyer intent by themselves.

## 8. `opportunities`

Canonical lead cluster.

```text
id uuid PK
workspace_id uuid FK
status text NOT NULL
current_fast_score smallint
current_band text
title text NULL
canonical_text text NOT NULL
fingerprint_near text
first_published_at timestamptz NULL
first_detected_at timestamptz NOT NULL
last_observed_at timestamptz NOT NULL
alerted_at timestamptz NULL
saved boolean NOT NULL DEFAULT false
created_at / updated_at
```

Indexes:
- workspace + first_detected desc;
- workspace + current_band + first_detected desc;
- workspace + status + first_detected desc;
- workspace + fingerprint_near.

## 9. `observations`

One source event.

```text
id uuid PK
opportunity_id uuid FK
source_id uuid FK
connector_type text
source_event_id text
source_published_at timestamptz NULL
connector_received_at timestamptz NOT NULL
text_original text NOT NULL
text_normalized text NOT NULL
text_search text NOT NULL
canonical_url text NULL
open_action_json jsonb NULL
author_json jsonb
community_json jsonb
fingerprint_exact text NOT NULL
fingerprint_near text NOT NULL
raw_payload_redacted jsonb NULL
raw_retention_until timestamptz NULL
created_at / updated_at
```

**Unique:** `(source_id, source_event_id)`.

Indexes:
- opportunity;
- source + connector_received_at desc;
- fingerprint exact;
- fingerprint near/recent candidate support.

Add GIN/trigram search only when dashboard query plan justifies it.

## 10. `score_results`

Immutable:
- opportunity ID;
- observation ID optional;
- kind FAST/ENRICHED;
- scoring version;
- relevance/freshness/total;
- band;
- suppressed;
- structured detail JSON;
- created_at.

## 11. `notifications`

```text
id uuid PK
opportunity_id uuid FK
channel text CHECK TELEGRAM...
generation int DEFAULT 1
status PENDING|SENDING|SENT|FAILED|EXPIRED
external_chat_id text
external_message_id text NULL
attempt_count int
last_error_code text NULL
telegram_request_started_at timestamptz NULL
telegram_accepted_at timestamptz NULL
created_at / updated_at
```

Unique `(opportunity_id, channel, generation)`.

## 12. `feedback`

Immutable:
- opportunity ID;
- user ID;
- `RELEVANT | NOT_RELEVANT | SPAM | WRONG_INTENT | WRONG_SERVICE | GOOD_LEAD`;
- note;
- created_at.

## 13. `opportunity_status_events`

Immutable transition log:
- from/to;
- actor;
- source TELEGRAM/DASHBOARD/SYSTEM;
- occurred_at.

## 14. `outcomes`

One current summary plus status history:
- opportunity unique;
- contacted_at;
- client_replied_at;
- won_at;
- lost_at;
- revenue_amount numeric;
- ISO currency;
- notes.

## 15. `reply_templates`

- workspace;
- name;
- locale;
- service type optional;
- body;
- allowed placeholders;
- version;
- active;
- timestamps.

## 16. Android tables

`android_devices`:
- workspace;
- name;
- token_hash/key metadata;
- enabled;
- capability level;
- last_seen;
- app version.

`android_notification_refs`:
- device;
- event ID;
- opaque notification ref;
- openable estimate/status;
- short retention metadata.

Never store an Android `PendingIntent` server-side; it is a local OS object.

## 17. `audit_log`

Actor, action, target type/id, safe diff JSON, request ID, timestamp. No raw credentials.

## 18. Hot-path transaction

Recommended:
1. begin;
2. insert observation; conflict on source/event returns existing result;
3. find/create/merge opportunity;
4. insert FastScore;
5. if threshold -> insert unique `notifications(PENDING)`;
6. commit;
7. call Telegram;
8. update notification SENT/message ID.

The DB hop is intentional correctness protection. Optimize indexes/query count rather than removing it.

## 19. Retention defaults

Starting defaults:
- raw redacted payload: 7 days;
- Android raw/minimized notification fields: <=7 days;
- canonical lead history: 180 days;
- audit: 365 days;
- auth/security logs: 30–90 days.

All configurable.

## 20. Migration rules

- no destructive migration on startup;
- coherent migration per change;
- expand/migrate/contract for destructive evolution;
- CI blank-DB migration;
- representative upgrade test for risky changes;
- schema code and migration ship together.
