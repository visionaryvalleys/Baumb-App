# Phase 0 repository audit

Date: 22 November 2026. Scope: read the repository and the live Neon default branch. No application source, schema, migration, dependency, or deployment file was changed for this audit. The only additions are this documentation set and a copy of the master specification.

## What the specification assumes, and what this repository is

The master specification describes a React Native and Expo client, an Express and TypeScript API, Prisma or Drizzle, Redis or BullMQ, and a separate mobile authentication client. That is not this repository.

This repository is a Next.js 16.4.1 App Router web application (`package.json` name `sreeteish`). The phone UI is React 19 rendered by Next.js. A Capacitor project under `mobile/` loads the deployed site; it is not a React Native application and it is not the source of the workout screens. There is no `app.json` Expo config, no Prisma schema, and no Drizzle schema in the tree that was inspected.

Authentication is a server session. `src/server/auth.ts` hashes passwords with scrypt and sets the cookie `baumb_session`. Route handlers call `getSessionUser()`. There is no separate mobile identity service.

Gemini, OpenAI, and Anthropic clients exist under `src/server/` for explanation and food lookup. Workout numbers are produced by TypeScript in `src/calculations/` and `src/engine/`. An AI model does not choose loads, sets, or substitutions.

## Stack that is actually present

| Area | What is in the repo |
| --- | --- |
| UI | Next.js App Router, React 19, Tailwind CSS 4, route groups `(app)` and `(auth)` |
| API | Route handlers in `src/app/api`, same deployment as the pages |
| Data | Neon Postgres. `pg` in `src/server/db.ts`. Schema file `db/schema.sql`, applied by `ensureSchema()` on connection |
| Journal | One JSONB document per user in `user_data.state_json`, optimistic `revision` |
| Tests | Vitest. 66 files, 512 tests, all passed on 22 November 2026 |
| Errors | `@sentry/nextjs` is a dependency. No product feature-flag table was found |
| Jobs | No Redis, BullMQ, or cron worker. In-process queues exist only for food-model batching and request limiting |

## Workout code that already exists

Do not treat the workout product as a green field.

- Types: `Workout`, `WorkoutExercise`, `WorkoutSet`, `WorkoutPlan`, `Exercise`, `ExercisePrescription` in `src/lib/types.ts`.
- Catalogue: `src/lib/exercises.ts`, about 100 exercises, with muscle, equipment, movement pattern, and level.
- Session builder: `src/calculations/workout.ts` (`buildSplitSession`, `generateWorkoutPlan`, `suggestNextLoad`, `setBias`).
- Read-only engine adapters: `src/engine/workout/` evaluates profile, readiness, exercise selection, session volume, substitutions, progression, and recovery. `engines.ts` calls the calculation functions. It is not wired as a new persistence layer.
- Screens: `/workouts`, `/workouts/today`, `/workouts/new`, `/workouts/after`, `/workout`, `/exercises`, `/plan`, `/activity`, `/progress`.

## Phase 0 result

The specification can be implemented only by mapping its entities onto this Next.js journal, or by an explicit later decision to add relational tables beside `user_data`. That decision is not made here. Phase 1 is not started.
