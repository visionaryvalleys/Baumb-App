# Reliability and capacity plan

Planning envelope only. No load test was run in Phase 1. These numbers are not a measure of the current site and not a production claim.

## Design envelope

The owner has not set a capacity target. Until that number is chosen, new queries and handlers are shaped for this envelope:

| Measure | Envelope used for design |
| --- | --- |
| Monthly active users | 1,000 |
| Peak concurrent sessions | 50 |
| Ordinary API requests | 5 per second |
| Programme draft calculations | 1 every 5 seconds |
| Background jobs | 0. No durable worker exists |
| AI explanations | Inside the current model-call limits. A draft still returns if the model is down |
| Database | Neon project Baumb, Postgres 18, `aws-us-east-2`, autoscale 0.25–2 CU |
| Pool | `max: 10` in `src/server/db.ts` |
| Region | One. No replica is assumed |

A release that needs more than this envelope needs a measured load test first. The specification's 99.9% availability and p95 targets are starting objectives for that test, not a result.

## What already protects the app

- Pool cap 10, idle timeout 30s, connection timeout 20s.
- `Semaphore` in `src/server/limits.ts` rejects with 503 when the in-memory wait queue is full. That queue dies with the process.
- `rate_windows` and `ops_alerts` persist rate and alert state.
- `PUT /api/data` uses `revision`, so a retried save cannot silently overwrite another device.
- Model failure in the existing clients returns fallback text. Workout logging does not call those clients.
- `errorResponse` hides SQL and stack traces.

## Failure behaviour for the later routes

| Failure | Behaviour |
| --- | --- |
| Model unavailable, slow, or malformed | Draft and logging still succeed. Explanation falls back to `reasonCodes`. Flag `ai_explanation` can be off |
| Database unavailable | 503, retryable, no success body |
| Journal revision conflict on accept | 409 with the current journal. No second published version |
| Duplicate `Idempotency-Key` | Return the first result. Do not insert again |
| Knowledge row missing or unapproved | Treat as missing data. Do not fill a muscle action from the model |
| Flag off | Route responds 404. Current pages keep today's session builder |
| Process restart | In-memory queues are empty. No job is acknowledged that was not committed. There is no worker to resume |
| Partial profile | Engine status `insufficient_data`. No invented body weight, RIR, or recovery score |

## Observability already available

Sentry is a dependency. `ai_requests` records model task, status, tokens, and latency. `ops_alerts` records operational alerts. New decision rows, when they exist, carry `engineVersion`, `ruleVersion`, and `inputHash` from `EngineOutput`.

Phase 1 adds no metric and no dashboard. A later phase adds timers on the draft handler before the flag is turned on for anyone.

## Objectives to measure later

Taken from the specification as targets for a future test, not as current performance:

| Measure | Target to test against |
| --- | --- |
| Simple read | p95 under 300 ms, excluding the client network |
| Deterministic draft | p95 under 1.5 s for a normal week |
| Explanation | Timed separately, and it must not block logging |
| Error rate | Under 1%, excluding 400 validation |
| Integrity | An acknowledged write is still readable after the response |
| Isolation | A second user cannot read the first user's draft or decision |

## Dependencies

```text
pages -> /api/data and future /api/v1/workout-intelligence
route -> getSessionUser -> sessions, users
route -> engine/workout -> calculations/workout -> exercises.ts
route -> Postgres (journal today; knowledge tables only after Phase 2)
explanation -> model client -> ai_requests
```

If Postgres is down, both logging and drafts fail closed. If only the model is down, logging and the deterministic draft continue. If a knowledge table is missing, the draft reports missing data and the journal path still saves the session.
