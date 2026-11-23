# ADR 0002 — The journal remains the execution log

Date: 22 November 2026. Status: accepted for Phase 1.

## Decision

Performed workouts stay in `user_data.state_json` and keep saving through `PUT /api/data` and `revision`. New scientific tables and, later, programme versions and decision rows are additive Postgres tables. They do not replace the journal in the first migration.

## Context

One JSON document per user already holds profile, plan, workouts, meals, and recovery. Two devices coordinate with `revision`. Moving sets out without a merge rule would drop a save from the other device.

## Consequences

Phase 2 creates empty knowledge and decision tables. It does not backfill `workouts[]`. Programme tables store the plan. The journal stores what was performed. `state_json.audit` is not reused as the decision log.
