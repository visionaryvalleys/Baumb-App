# Target architecture

Phase 1 reconciliation. Nothing in this document is deployed. No route, table, or engine was added.

## Fit to this application

The product UI remains the Next.js App Router. Authentication remains `getSessionUser()` and the `baumb_session` cookie. The journal remains `user_data.state_json`, saved by `PUT /api/data` with `baseRevision`.

The engines stay modules inside this Next.js server. They are not a second Express process and not a React Native client. `src/calculations/workout.ts` remains the only place that turns a logged set into the next load. `src/engine/workout/` remains the typed wrapper around those calculations. A later phase extends those modules. It does not add a parallel progression implementation.

Gemini, OpenAI, and Anthropic stay explanation and food-lookup clients. They do not choose loads, sets, or substitutions.

## Domains

| Domain | Store | Who may write |
| --- | --- | --- |
| Scientific knowledge | New schemas `evidence`, `anatomy`, `biomechanics`, `exercise`. Empty until a reviewed import is approved | No user-facing write. A later admin path, still behind the session, and only after review status exists |
| Profile, goal, equipment | Existing `users` plus `state_json.profile` and `.goal` | The signed-in user, through the current journal save |
| Programme prescription | Later: `training_science` versions. Today: `state_json.plans` | The signed-in user accepts a draft. Published rows are immutable; a change is a new version |
| Workout execution | `state_json.workouts` until a later phase is approved to copy logs out | The signed-in user, through `PUT /api/data` |
| Decision intelligence | Later: `workout_intelligence` decision rows. Today: `EngineOutput` in memory and tests, plus `state_json.audit` where the app already writes it | Server only, for the session user. The user accepts or rejects; the server does not overwrite a logged set |
| AI text | `ai_requests` counts and status. No prompt text | Existing model clients |
| Operations | `rate_windows`, `ops_alerts`, Sentry | Server |

Performed sets stay out of programme tables. Anatomy facts stay out of the profile JSON. A recommendation is not stored only as a chat transcript.

## Module boundaries

| Module | Owns | May call | May not |
| --- | --- | --- | --- |
| `src/app/api/data` | Journal read and revisioned write | Auth, Postgres | Workout arithmetic |
| `src/calculations/workout.ts` | Session build and next load | Exercise catalogue, goal config | HTTP, Gemini, SQL |
| `src/engine/workout` | Typed evaluation, versions, input hash | The calculation functions | Another engine's tables |
| Future knowledge readers | Approved anatomy and exercise rows | Postgres, evidence ids | User journal mutation |
| Future programme module | Draft and published versions | Knowledge readers, training calculations, the user's constraints | Direct update of `workouts[]` |
| `src/server/gemini.ts` and the other model clients | Explanation text | `ai_requests` | Deterministic numbers, SQL written by the model |

Dependencies run inward: pages call route handlers, route handlers call engines, engines call calculations. Calculations do not import route handlers.

## Versioning

These versions are independent, and a saved programme or decision records each one it used:

| Version | Where it lives now | Later |
| --- | --- | --- |
| Engine shape | `SubEngine.version` | Unchanged |
| Rule thresholds | `SubEngine.ruleVersion` | Unchanged |
| Input identity | `EngineOutput.inputHash` | Unchanged |
| Knowledge dataset | Not stored | `knowledge_version` on approved claims and programme versions |
| Exercise catalogue | In-code `EXERCISES` ids | `exercise.exercise_variations` version, mapped from today's ids |
| API | Existing routes stay unversioned. New routes use `/api/v1/workout-intelligence/` | Old routes are not renamed |
| Prompt | Not versioned in the database | A prompt id on the explanation call, stored without the prompt body |

## Feature flags

Defined here, not wired. Default is off. While a flag is off, the current screen behaviour remains.

| Flag | What it would unlock |
| --- | --- |
| `workout_intelligence.knowledge_read` | Read approved muscles, movements, and exercises |
| `workout_intelligence.programme_draft` | Generate a draft the user can accept or reject |
| `workout_intelligence.adaptation` | Propose a change from logged history |
| `workout_intelligence.ai_explanation` | Ask a model to explain a result the engine already computed |

Storage for the flags is a later additive table. Phase 1 does not create it. There is no flag service in the repo today.

## What this phase does not add

No new schema, no new route, no queue, no cache, and no scientific rows. Background work stays in the existing in-process limiters. Those limiters are not a durable job queue. A durable queue is a separate decision after measurement, not part of this phase.
