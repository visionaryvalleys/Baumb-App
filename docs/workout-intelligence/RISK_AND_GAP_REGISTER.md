# Risk and gap register

Phase 0 only. No mitigation was coded.

| Id | Risk | Evidence | Why it blocks a naive port of the spec |
| --- | --- | --- | --- |
| R1 | The spec names React Native, Expo, Express, and Prisma. This app is Next.js route handlers and a JSON journal. | `package.json`, `src/app/`, absence of Prisma | Copying the spec's folders would create a second client and a second API beside the one users already have |
| R2 | Sessions, sets, and the catalogue are not relational | `user_data.state_json`; no workout tables on the live default branch | New tables need a merge rule with `revision`, or they will diverge from the journal the UI saves |
| R3 | `ensureSchema()` replays all of `db/schema.sql` on connect | `src/server/db.ts` | A destructive statement in that file runs in production on the next boot. New work needs additive SQL only, in a later approved phase |
| R4 | Live schema has leftover gallery, music, and `users.music_service` | Neon table list versus `db/schema.sql` | Dropping "unknown" tables would delete data that is not in git. Leave them until a separate cleanup is approved |
| R5 | No row-level security | `db/schema.sql` has no `ENABLE ROW LEVEL SECURITY` | Every new query must filter by the session user. A missed predicate exposes another person's training |
| R6 | No durable job runner | no Redis or BullMQ dependency | Weekly and monthly jobs in the spec have nowhere to run. Do not invent an in-memory cron and call it durable |
| R7 | The calculation engine already decides loads | `suggestNextLoad`, `src/engine/workout/engines.ts` | A second progression implementation will disagree with the session screen. Extend the existing functions or replace them in one place, with the old tests still passing |
| R8 | Journal size | `PUT /api/data` allows up to 40 million characters | Nested decision payloads inside `state_json` make the whole document larger on every save. A decision log belongs outside the document if it is retained forever |
| R9 | Two devices | `revision` conflict returns 409 | Set logging that ignores `baseRevision` will lose the other device's meals and workouts |
| R10 | AI consent is a timestamp, not a per-feature policy | `users.ai_consent_at` | Explanation calls still need the existing consent check. The model must not become the source of the load |
| R11 | Scientific tables in the spec are not yet sourced inside this repo | spec sections 10–16 name formulas; this audit did not import them | Phase 1 must not invent coefficients. Each number needs the citation the spec itself requires, checked before code |
| R12 | Gallery and music tables look unused by current pages | app routes have no gallery or music page in the page list | Confirm they are unused before any drop. Phase 0 did not query their row counts, so "unused" is not proven |

## Open questions for approval

1. Should new workout facts be new Postgres tables, or an append-only section that still saves through `PUT /api/data`?
2. The spec's Expo client will not be built inside this repo unless you explicitly want a second client. Confirm the Next.js screens remain the product UI.
3. Is extending `src/calculations/workout.ts` and `src/engine/workout/` the required path, so there is one progression answer?
4. Should leftover `gallery_*`, `music_*`, `follows`, and `users.music_service` be left in place for this project?
