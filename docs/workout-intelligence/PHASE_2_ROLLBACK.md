# Rollback and forward recovery

The migration is `db/migrations/20261122_workout_intelligence.sql`. It is not in `db/schema.sql`.

## Forward

Run that file once against a branch that should receive the empty tables. `CREATE TABLE IF NOT EXISTS` and `CREATE OR REPLACE FUNCTION` make a second run safe for those objects. The constraints are dropped and re-added by the file.

Do not run it against the default branch until that apply is explicitly approved. The app server would not be the right runner, because `ensureSchema()` replays `db/schema.sql` only, and this file is separate on purpose.

## Rollback

While the new tables are still empty, rollback is:

```sql
DROP SCHEMA workout_intelligence CASCADE;
DROP SCHEMA training_science CASCADE;
DROP SCHEMA exercise CASCADE;
DROP SCHEMA biomechanics CASCADE;
DROP SCHEMA anatomy CASCADE;
DROP SCHEMA evidence CASCADE;
```

That removes only those six schemas. It does not touch `public.users`, `public.user_data`, nutrition, or the board.

This drop was not executed. The temporary branch used for verification was deleted instead, which discarded the staged copy and left the default branch unchanged.

After any user-owned row exists, do not drop the schemas. Turn the feature flags off. The flags are still unwired. Published programme rows reject updates. A change is a new `program_versions` row.

## Recovery after a partial run

If a run stops midway, run the file again. Then confirm the six schemas and that `public.user_data` still has `state_json` and `revision`.
