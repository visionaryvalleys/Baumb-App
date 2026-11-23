# Current architecture

Inspected 22 November 2026. This describes the running Next.js application, not the React Native layout in the master specification.

## Request path

1. The browser loads a Next.js page. Authenticated product pages live under `src/app/(app)/`.
2. The layout reads the session cookie `baumb_session`. `getSessionUser()` in `src/server/auth.ts` looks up the hashed token in `sessions` and the person in `users`.
3. The journal is loaded and saved through `GET` and `PUT /api/data` (`src/app/api/data/route.ts`). The body is one `AppState` object (`schemaVersion: 2`) plus `baseRevision`. A stale revision returns 409. An encrypted journal envelope is rejected if a later save is not also an envelope.
4. Workout plans and logged sessions are fields on that object (`plans`, `workouts`, `goal`, `profile`, `recovery`, `dayOverrides`). They are not rows in their own tables.
5. Deterministic functions in `src/calculations/workout.ts` build the day's exercises and the next-load suggestion. The UI stores the result back into the journal. `src/engine/workout/engines.ts` wraps those functions for tests and evaluations. It does not write the database by itself.

## Process model

One Next.js deployment serves pages and route handlers. `src/server/db.ts` opens a Postgres pool and runs `db/schema.sql` through `ensureSchema()` when the server connects. There is no separate API process, no Prisma client, and no background worker.

`src/server/limits.ts` queues excess HTTP work in memory and can return 503. `src/server/food-ai.ts` batches food lookups in memory. Neither queue survives a restart, and neither is a workout-decision queue.

## Auth and identity

- Email and password: scrypt hash on `users.password_hash`.
- Google: `users.google_sub`, routes under `src/app/api/auth/google/`.
- Session: `sessions.token_hash`, expiry, user agent. Cookie name `baumb_session`.
- Age confirmation and AI consent are columns on `users` (`age_confirmed`, `ai_consent_at`).

Authorization is "this session's user id". The journal query is `WHERE user_id = $1`. Postgres row-level security policies were not found in `db/schema.sql`.

## AI boundary

`src/server/gemini.ts`, `openai.ts`, and `anthropic.ts` stream model text. `ai_requests` stores task name, provider, token counts, and status. It does not store prompt or answer text. Workout load, set count, and exercise choice stay in `src/calculations/` and `src/engine/`.

## What is absent

Redis, BullMQ, a versioned migration history (the schema file is reapplied in full), a feature-flag service, and a relational workout schema. The Capacitor project under `mobile/` is a shell around the site.
