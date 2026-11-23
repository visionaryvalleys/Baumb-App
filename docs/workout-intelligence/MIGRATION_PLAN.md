# Migration plan

Phase 1 plans the sequence. It does not ship SQL. `db/schema.sql` is unchanged. Production Neon was not written.

## Why SQL is not in this phase

`ensureSchema()` in `src/server/db.ts` runs all of `db/schema.sql` on the next server query. The development server uses the production database URL. A statement added to that file would run on the live default branch the next time the app queried it. Production execution waits for an explicit approval after a staging run, which is Phase 2.

## Rules for the later migration

- Additive only: `CREATE SCHEMA IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`.
- No `DROP`, no `TRUNCATE`, no rewrite of `users`, `sessions`, `user_data`, nutrition tables, or board tables.
- No backfill of journal workouts in the first migration.
- No seed of muscles, movements, or coefficients. Empty tables are valid.
- `users.music_service`, `follows`, `gallery_*`, and `music_*` stay. They are out of scope.
- Rollback of an unreleased table is `DROP TABLE` of that new table only, and only before any user row exists. After a user row exists, rollback is forward-only: disable the feature flag and leave the rows.
- Because `ensureSchema()` replays the file, a later `DROP` cannot be left in `db/schema.sql`. Recovery instructions live beside the migration, not inside the replayed file.

## Sequence

Foreign keys dictate the order. Each step is one reviewed change.

1. `evidence` schema: sources, claims, claim_sources, and the claim association tables. Claims exist before any anatomy row points at one.
2. `anatomy` schema: regions, structures, muscles, attachments, aliases, architecture. Muscle parent ids reference muscles. Attachments reference structures.
3. `biomechanics` schema: categories, movements, planes, axes, bridges, joints (`region_id`), joint actions, contraction types, muscle movement actions, contraction capabilities.
4. `exercise` schema: categories, equipment, resistance profiles, exercise families, variations (`legacy_id` text, unique, matching `EXERCISES[].id`), muscle roles, joint actions, movement patterns, equipment links, constraints, safety rules.
5. `training_science` schema: templates, versions, sessions, session exercises. `program_versions.user_id` references `users(id)`. Session exercises reference variations, not free-text names.
6. `workout_intelligence` schema: decisions and the observation, hypothesis, experiment, outcome, evidence, alternative, and review-history tables. `user_id` references `users(id)`.

Indexes in that same step, only for the filters named in `API_CONTRACTS.md`: approved knowledge by id, drafts by `(user_id, id)`, decisions by `(user_id, id)`, idempotency by `(user_id, idempotency_key)`.

## Authorization in the database

Application queries filter by the session user. Row-level security is not turned on in the first migration, because the current role used by the app owns the tables and the rest of the app does not use RLS. A later phase can add RLS only if a second database role exists. Until then, every new query takes `user_id` from `getSessionUser()` and a test must show a second user receives 404.

Knowledge reads have no `user_id`. The query adds `review_status = 'approved'`.

## What is not migrated

- `state_json` shape stays `schemaVersion: 2`.
- Logged sets stay in the journal.
- `src/lib/exercises.ts` stays the catalogue the screens read.
- Board scores stay a count.

Copying history out of the journal is a separate plan. It has to preserve `revision` so a meal saved on the other device is not lost. That plan is not this sequence.
