# Phase 2 verification

Date: 22 November 2026. Migration file: `db/migrations/20261122_workout_intelligence.sql`.

The file is not included in `db/schema.sql`, so `ensureSchema()` does not run it. It was applied on Neon temporary branch `br-noisy-hill-b5p1xaee` and checked there. That branch was then deleted. A read of the default branch `br-proud-band-b58sa1z0` after deletion found none of the new schemas. The live database was not changed.

## Tables created on the temporary branch

| Schema | Tables |
| --- | --- |
| anatomy | 6 |
| biomechanics | 14 |
| evidence | 8 |
| exercise | 12 |
| training_science | 5 |
| workout_intelligence | 9 |

54 tables. No rows were seeded.

## Integrity, on that branch

| Check | Result |
| --- | --- |
| Muscle parent equal to itself | Rejected, `muscles_check` |
| Two-muscle cycle | Rejected, `muscles_no_cycle` |
| Muscle approved with no claim | Rejected, `muscles_approved_have_provenance` |
| Decision for an unknown user | Rejected, foreign key to `users` |
| Update of a published programme version | Update returned no row. `version_number` stayed 1 and `status` stayed `published` |
| Rows left by those checks | 0 muscles, and the temporary user used for the publish check was deleted |

## Query plans, on empty tables

| Query | Plan |
| --- | --- |
| Approved muscles, `ORDER BY id LIMIT 50` | Index Only Scan on `muscles_approved_id` |
| Programme versions by `user_id` | Bitmap Index Scan on `program_versions_user` |
| Decisions by `user_id` | Bitmap Index Scan on `program_decisions_user` |

## App tests

`npm test` after the migration file and its file-level test were added: 67 files, 513 tests, passed. The file-level test checks the migration names the mapped tables and does not rewrite `users`, `sessions`, or `user_data`.
