# Documentation Index

`MASTER_PLAN.md` at repository root is authoritative. These documents refine it.

## Product
- `01-product/01_PRODUCT_REQUIREMENTS.md`

## Architecture and contracts
- `02-architecture/02_SYSTEM_ARCHITECTURE.md`
- `02-architecture/04_EVENT_SCHEMA_AND_API_CONTRACTS.md`
- `02-architecture/17_ARCHITECTURE_DECISIONS.md`

## Platform connectors
- `03-connectors/03_PLATFORM_CONNECTORS.md`
- `03-connectors/10_ANDROID_FACEBOOK_BRIDGE.md`
- `03-connectors/25_PLATFORM_ACCESS_MATRIX.md`

## Data and realtime pipeline
- `04-data-pipeline/05_DATABASE_SCHEMA.md`
- `04-data-pipeline/06_QUEUE_AND_REALTIME_PIPELINE.md`

## Matching intelligence
- `05-intelligence/07_SCORING_AND_CLASSIFICATION.md`
- `05-intelligence/08_KEYWORD_TAXONOMY_VI_EN.md`

## User interfaces
- `06-interfaces/09_TELEGRAM_BOT_UX.md`
- `06-interfaces/11_DASHBOARD_CONTROL_PLANE.md`

## Operations
- `07-operations/12_SECURITY_PRIVACY_COMPLIANCE.md`
- `07-operations/13_OBSERVABILITY_SLO_RUNBOOK.md`
- `07-operations/14_TESTING_STRATEGY.md`
- `07-operations/15_DEPLOYMENT_AND_DEVOPS.md`
- `07-operations/19_ENVIRONMENT_VARIABLES.md`
- `07-operations/21_RISK_REGISTER.md`

## Delivery
- `08-delivery/16_ROADMAP_AND_BACKLOG.md`
- `08-delivery/20_ACCEPTANCE_TEST_MATRIX.md`
- `08-delivery/23_HANDOFF_CHECKLIST.md`
- `08-delivery/24_PHASE0_IMPLEMENTATION_SPEC.md`

## Research and reuse
- `09-research/18_OPEN_SOURCE_COMPONENTS.md`
- `09-research/22_SOURCE_REFERENCES.md`

## Mandatory coding-agent read order
1. `../AGENTS.md`
2. `../MASTER_PLAN.md`
3. `00-overview/IMPLEMENTATION_ORDER.md`
4. current phase specification
5. only the supporting docs referenced by that phase

Do not force an agent to reread every document before every small task. The root authority files plus the current phase and directly relevant specs are sufficient.
