# Deployment and DevOps

## 1. MVP topology

One Linux VPS is appropriate until measurement says otherwise. Android bridge uses the owner's physical phone.

## 2. Compose services

Reference:
- `postgres` — PostgreSQL 18;
- `valkey`;
- `api`;
- connector processes (`threads`, `x`, `bluesky`, others);
- `worker`;
- `web`;
- `prometheus`;
- `grafana`;
- TLS reverse proxy.

A single connector image may accept `CONNECTOR_TYPE` to run different adapters.

## 3. Runtime pinning

- production Node: 24 LTS;
- pin exact tested patch in container/release;
- lockfile committed;
- security patch upgrades deliberate + tested;
- do not deploy `latest` tags.

## 4. Network

Public:
- 80 -> redirect;
- 443 -> reverse proxy.

Private:
- Postgres;
- Valkey;
- metrics/internal services.

Prometheus/Grafana protected by network/auth.

## 5. Database

- persistent volume;
- no public port;
- least-privilege app DB user;
- daily backup minimum;
- encrypted off-host copy;
- restore drill;
- disk alerts.

## 6. Valkey

- private network;
- auth/ACL where appropriate;
- persistence according to BullMQ durability;
- memory policy must not evict live queue data unexpectedly;
- not the sole authoritative checkpoint store.

## 7. Environments

### local
Synthetic/mocks, no production platform token needed.

### staging
Dedicated/test app credentials where available; read-only behavior; test Telegram chat.

### production
Real sources, explicit enable flags.

Production tokens never used in unit tests.

## 8. CI

PR pipeline:
1. frozen install;
2. format/lint;
3. typecheck;
4. unit/contract;
5. Postgres/Valkey;
6. migrations/integration;
7. scoring evaluation;
8. build;
9. Android debug build when configured;
10. secret/dependency scan;
11. container build.

Release:
- immutable version/tag;
- optional SBOM;
- staging deploy;
- smoke;
- manual promotion initially.

## 9. Deployment order

1. backup/check DB;
2. apply backward-compatible migrations;
3. deploy API/domain;
4. deploy connector processes one at a time;
5. verify health/metrics;
6. deploy web;
7. enable new feature flag only after healthy.

## 10. Rollback

- previous image retained;
- new connector independently disable-able;
- destructive schema change separated;
- document rollback command;
- if protocol integration causes incident, disable source first rather than rolling whole system when possible.

## 11. Cost controls

Track:
- X API usage/cost;
- enrichment cost;
- VPS/storage;
- outbound bandwidth.

Add daily/monthly thresholds. A broad X rule or runaway AI worker must not produce surprise spend.

## 12. Production hardening checklist

- TLS;
- backups;
- secret storage;
- firewall;
- automatic restart policy;
- resource limits;
- log rotation;
- disk alerts;
- NTP/time correct;
- health checks;
- container image versions pinned;
- Android device heartbeat;
- current platform access review.
