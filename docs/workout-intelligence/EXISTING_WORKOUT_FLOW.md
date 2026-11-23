# Existing workout flow

Traced from the App Router pages and `src/calculations/workout.ts`. No screen was changed during this audit.

## Plan

Onboarding collects sex, body, goal, experience, days per week, session length, equipment, and split (`src/lib/types.ts` `Profile` and `Goal`). `generateWorkoutPlan` and `weekStructure` turn that into a week: weekday, day name, focus, and a list of `ExercisePrescription` (sets, rep range, rest, RPE, optional starting kilograms). The plan is stored on the journal as `plans` and `activePlanId`.

## Today's session

`/workouts` and `/workouts/today` show the day. `buildSplitSession` picks exercises with `pickExercise` from `src/lib/exercises.ts` using split, goal, equipment access, minutes, recent workouts, and recovery. `setBias` can shorten or hold volume from recent recovery. The person can switch, change equipment, or skip from the session screen. Those controls already exist in `src/components/workout/split-workout.tsx`.

## Logging

A session becomes a `Workout` on `state_json.workouts`: planned prescription and actual sets side by side. Loads are stored in kilograms; `unit` records what was typed. Warm-up sets are flagged and left out of working-set totals. Status is `completed` or `partial`. Save goes through `PUT /api/data` with `baseRevision`. The home and activity screens read the same journal.

`/workouts/after` and `/activity` are the post-session and daily-log surfaces. Recovery entries (sleep, resting heart rate, HRV, stress) live on `state_json.recovery`.

## Next load

`suggestNextLoad` compares the last working sets with the prescription and returns a suggestion. It is a pure function. It does not call a model and it does not write a decision row.

## Read-only engine

`src/engine/workout/engines.ts` normalizes a `WorkoutUserContext` and calls the same calculation functions for profile, readiness, exercise selection, session volume, substitution, progression, and recovery. Tests cover the contract, validation, units, and decision history. This layer is the closest thing to the proposed engine boundary. It does not own persistence, idempotency keys, or an explanation record.

## Catalogue

`getExercise` reads the in-memory list. Muscles include chest, back, legs, shoulders, arms, core, full body, and cardio. Movement patterns include the main lifts plus isolations. There is no database exercise id distinct from these string ids.
