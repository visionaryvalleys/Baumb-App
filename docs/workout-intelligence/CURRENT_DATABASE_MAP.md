# Current database map

Live database: Neon project `shy-hall-66577689` (name Baumb), Postgres 18, default branch, read on 22 November 2026 with the Neon table list and column describe calls. No rows were written. No SQL that changes data was run.

The checked-in definition is `db/schema.sql`. It is applied by `ensureSchema()` in `src/server/db.ts`. It is not a Prisma or Drizzle migration history.

## Tables in both the live database and `db/schema.sql`

Public: `users`, `sessions`, `user_data`, `foods`, `food_keys`, `board_scores`, `board_award`, `board_reports`, `password_resets`, `ai_requests`, `rate_windows`, `ops_alerts`.

Schema `nutrition`: `food_sources`, `nutrients`, `foods`, `food_aliases`, `food_nutrient_facts`, `food_portions`, `recipes`, `recipe_ingredients`, `recipe_yields`, `recipe_nutrition_snapshots`, `brands`, `products`, `product_barcodes`, `product_label_versions`, `product_nutrient_facts`.

`user_data` columns confirmed live: `user_id` uuid primary key, `state_json` jsonb not null, `revision` integer default 1, `updated_at` timestamptz. Foreign key to `users(id)` on delete cascade. This is where profile, goal, plans, workouts, meals, weights, recovery, and photos metadata live.

`users` columns confirmed live: `id`, `email`, `name`, `password_hash` (nullable), `created_at`, `last_sign_in_at`, `age_confirmed`, `ai_consent_at`, `google_sub`, and `music_service`.

## Live tables that are not in `db/schema.sql`

`follows`, `gallery_comments`, `gallery_media`, `gallery_posts`, `music_playlist_tracks`, `music_playlists`, `music_tracks`.

`users.music_service` is also live and is not created by the current `db/schema.sql`. These leftovers are from gallery and music features already removed from the app. They are not a workout model. Phase 0 does not drop them.

## Workout data today

There is no `workout_sessions`, `workout_exercises`, `workout_sets`, or `exercise_catalog` table. A logged session is an element of `state_json.workouts`. The TypeScript shape is `Workout` in `src/lib/types.ts`: id, name, type, date, duration, exercises, notes, status `completed` or `partial`, optional plan ids. Each exercise has planned prescription and actual sets. A set stores reps and `weightKg`, plus optional unit, RIR, RPE, and warmup. The catalogue is the constant `EXERCISES` in `src/lib/exercises.ts`, not a database table.

`board_scores` stores public workout counts for the shared board. It is not the session log.

## Proposed entities, mapped to what exists

| Proposed | Closest current store | Gap |
| --- | --- | --- |
| User, profile, goal | `users` plus `state_json.profile` and `.goal` | Profile is document fields, not columns |
| Exercise | `src/lib/exercises.ts` | Not relational; no version row |
| Workout template / plan | `state_json.plans`, `WorkoutPlan` | No template version table |
| Workout session | `state_json.workouts[]` | No session table, no idempotency key column |
| Session exercise and set | nested `exercises[].sets[]` | No set row, no server-side set constraint |
| Recovery and check-in | `state_json.recovery`, `dayOverrides` | No check-in table |
| Decision and explanation | calculation return values, some audit entries on the journal | No append-only decision table |
| AI request | `ai_requests` | Counts and status only; no prompt text, by design |
| Job | none | No durable queue |

## Constraints and indexes that matter before any new table

`user_data` is one row per user. Two devices share it through `revision`. A second writer of workout rows must keep that revision check, or split workout rows out and define how they merge back. Nutrition tables already use validity windows (`valid_to`) so old facts stay. Workout history does not have an equivalent table. Row-level security is not declared in `db/schema.sql`. Isolation today is the `user_id` predicate in application SQL.
