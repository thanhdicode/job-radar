# Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Facebook notification lacks full text/link | High | High | FB-0 spike, capability levels, no assumed permalink |
| Facebook push itself delayed | Medium/High | High | measure source->Android separately; don't misreport internal latency |
| Threads quota prevents aggressive polling | Medium | High | adaptive scheduler, query prioritization, measure headers |
| X rule volume/noise creates cost | Medium | High | narrow rules, cost/usage metrics, budget threshold |
| API/schema changes | Medium | High | adapter contracts, fixtures, parser health, current docs |
| False positives cause notification fatigue | Medium | High | hard negatives, 85% precision gate, feedback loop |
| Overfiltering misses leads | Medium | Medium | REVIEW storage/digest, recall metric, corpus tuning |
| Duplicate alert storm | Low/Med | High | DB unique constraints, crash tests, notification intent uniqueness |
| Token leak | Low | Critical | secret handling, scan, redaction, rotation |
| Unsupported automation restricts account | Medium if ignored | High | explicit no-go architecture and access-basis review |
| Jetstream pre-1.0 breakage | Medium | Medium | official firehose/stable abstraction |
| Valkey outage loses async jobs | Low/Med | Medium | Postgres authoritative + recovery scan |
| Postgres loss/disk full | Low | Critical | backups, off-host copy, disk alert, restore test |
| Android background restrictions | Medium | Medium | real device soak, WorkManager retry, heartbeat |
| Android overcollects notifications | Low with controls | High | package filter before persistence, tests, short retention |
| AI hallucinated budget/summary | Medium | Medium | structured output, label inference, deterministic evidence retained |
| AI cost runaway | Low/Med | Medium | disabled default, cost cap, concurrency/timeout |
| Dashboard becomes hot-path dependency | Low | High | architecture tests and process boundary |

## Highest-priority unknowns

1. Facebook notification field/open behavior on owner's actual Android device.
2. Real Threads polling budget/limits for the app.
3. X access-plan cost/rule constraints.
4. Vietnamese buyer-intent precision on real group data.

Resolve by measurement, not speculation.
