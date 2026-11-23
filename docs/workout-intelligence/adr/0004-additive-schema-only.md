# ADR 0004 — Additive schema only

Date: 22 November 2026. Status: accepted for Phase 1.

## Decision

No change to `db/schema.sql` in Phase 1. The later migration is `CREATE … IF NOT EXISTS` only. `users`, `sessions`, `user_data`, nutrition, and board tables are not altered. Live leftovers `follows`, `gallery_*`, `music_*`, and `users.music_service` are not dropped.

## Context

`ensureSchema()` replays `db/schema.sql` against the database the server is connected to, which in development is production. A destructive statement would run on the next query. The leftovers are not in git and their row counts were not taken, so dropping them is not justified.

## Consequences

Production is unchanged by Phase 1. Rollback of a future empty table is a one-time drop kept out of the replayed schema file. After user rows exist, rollback is the feature flag, not a drop.
