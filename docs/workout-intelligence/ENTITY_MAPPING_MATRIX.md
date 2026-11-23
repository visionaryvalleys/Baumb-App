# Entity mapping matrix

Every proposed table is either new or explicitly left in the journal. No second copy of a live table is proposed. Inspected against `db/schema.sql`, the live Neon default branch of project `shy-hall-66577689`, and `src/lib/types.ts`.

Ownership for every user-owned row is `users.id` from the session. The client does not supply that id. Knowledge rows have no owner; they are shared and readable only when approved.

## Already stored, and kept

| Proposed idea | Existing store | Fields reused | Decision |
| --- | --- | --- | --- |
| User account | `users` | `id`, `email`, `name`, `password_hash`, `google_sub`, `age_confirmed`, `ai_consent_at` | Keep. Do not add workout columns |
| Session | `sessions` | `token_hash`, `user_id`, `expires_at` | Keep |
| Profile and goal | `state_json.profile`, `state_json.goal` | Sex, body size, goal type, experience, days, minutes, split, equipment, injuries | Keep in the journal. Do not copy into a profile table in the first migration |
| Logged session | `state_json.workouts[]` (`Workout`) | id, date, duration, status, plan ids, notes | Keep as the execution log |
| Logged exercise and set | `workouts[].exercises[]` | `exerciseId`, planned prescription, `sets[]` with `reps`, `weightKg`, `unit`, `rir`, `rpe`, `warmup` | Keep. Actual sets are not written into programme tables |
| Plan on the device | `state_json.plans`, `activePlanId` | Split, days, prescriptions | Keep until the user accepts a published programme version |
| Recovery | `state_json.recovery` | Sleep, resting heart rate, HRV, stress | Keep |
| Day off | `state_json.dayOverrides` | Rest or injury | Keep |
| Exercise label used by the app today | `src/lib/exercises.ts` `EXERCISES` | id, name, muscle, equipment, pattern, level | Remains the runtime catalogue until an approved `exercise.exercise_variations` row exists for that id |
| Public workout count | `board_scores` | counts only | Not a session log. Leave it |
| Model call meter | `ai_requests` | task, status, tokens, latency | Leave. Still no prompt text |
| Rate and alert rows | `rate_windows`, `ops_alerts` | existing columns | Leave |

`users.music_service`, `follows`, `gallery_*`, and `music_*` are live and absent from `db/schema.sql`. They are not workout entities. They are not dropped and not reused.

## Genuinely new

These names exist only in the specification. Creating them is Phase 2, after this map is accepted. They start empty. No anatomy or coefficient is invented to fill them.

### Evidence

| Table | Why it is new |
| --- | --- |
| `evidence.evidence_sources` | No citation table |
| `evidence.evidence_claims` | No reviewable claim |
| `evidence.claim_sources` | Spec requires many sources per claim |
| `evidence.claim_muscles` | Association, not a column on the muscle |
| `evidence.claim_joints` | Association |
| `evidence.claim_movements` | Association |
| `evidence.claim_exercises` | Association |
| `evidence.claim_programming_principles` | Association |

### Anatomy

| Table | Why it is new |
| --- | --- |
| `anatomy.anatomical_regions` | Muscle group on an exercise is a label, not a region hierarchy |
| `anatomy.anatomical_structures` | No attachment-site rows |
| `anatomy.muscles` | No muscle table. `MuscleGroup` is an 8-value label |
| `anatomy.muscle_attachments` | No origin or insertion |
| `anatomy.muscle_aliases` | No alias table |
| `anatomy.muscle_architecture` | No fibre or architecture row |

### Biomechanics

| Table | Why it is new |
| --- | --- |
| `biomechanics.movement_categories` | No category table |
| `biomechanics.movements` | `MovementPattern` is a code on the exercise, not a movement record |
| `biomechanics.movement_planes` | No plane table |
| `biomechanics.movement_axes` | No axis table |
| `biomechanics.movement_category_members` | Bridge |
| `biomechanics.movement_plane_associations` | Bridge |
| `biomechanics.movement_axis_associations` | Bridge |
| `biomechanics.movement_joint_actions` | Bridge |
| `biomechanics.movement_aliases` | Bridge |
| `biomechanics.joints` | No joint table |
| `biomechanics.joint_actions` | No joint-action table |
| `biomechanics.contraction_types` | No contraction lookup |
| `biomechanics.muscle_movement_actions` | No role-by-phase row |
| `biomechanics.muscle_contraction_capabilities` | No capability row |

### Exercise knowledge

| Table | Why it is new |
| --- | --- |
| `exercise.resistance_profiles` | Not stored |
| `exercise.exercise_categories` | `WorkoutType` is a session type, not this catalogue |
| `exercise.equipment` | `Equipment` is a TypeScript union |
| `exercise.exercises` | Family, distinct from today's catalogue id |
| `exercise.exercise_variations` | Today's catalogue id maps here later, one variation per current id |
| `exercise.exercise_muscle_roles` | One `muscle` field cannot store primary, secondary, and stabiliser |
| `exercise.exercise_joint_actions` | Not stored |
| `exercise.exercise_movement_patterns` | One `pattern` field |
| `exercise.exercise_equipment` | One `equipment` field |
| `exercise.exercise_constraints` | Not stored |
| `exercise.exercise_safety_rules` | Not stored |

The current catalogue is not deleted when variations exist. A variation row points at the existing string id. Screens keep calling `getExercise` until a flag switches the read.

### Programme prescription

| Table | Why it is new |
| --- | --- |
| `training_science.program_templates` | Journal plans are per user, not a shared template |
| `training_science.program_versions` | Journal plans have no immutable published version |
| `training_science.program_sessions` | `WorkoutDay` is inside the journal document |
| `training_science.session_exercises` | `ExercisePrescription` is inside that day |

`program_sessions` holds the plan. `state_json.workouts` holds what was performed. They are not merged into one table.

### Decisions

| Table | Why it is new |
| --- | --- |
| `workout_intelligence.program_decisions` | `EngineOutput` is not persisted |
| `workout_intelligence.decision_observations` | Not stored as rows |
| `workout_intelligence.decision_hypotheses` | Not stored |
| `workout_intelligence.decision_experiments` | Not stored |
| `workout_intelligence.decision_outcomes` | Not stored |
| `workout_intelligence.decision_evidence` | Not stored |
| `workout_intelligence.decision_alternatives` | Not stored |
| `workout_intelligence.scientific_review_history` | Not stored |

`state_json.audit` stays the existing calculation audit. It is not redefined as the decision log. New decisions go in the new tables so the journal document does not grow without a bound.

## Duplicate check

| Pair that could be confused | Resolution |
| --- | --- |
| `public.foods` and `nutrition.foods` | Pre-existing. Workout work does not add a third food table and does not merge these |
| Catalogue `Exercise.id` and `exercise.exercises` | Family versus the app's current id. The current id becomes `exercise_variations.legacy_id`, not a second family |
| `WorkoutPlan` and `program_versions` | Journal plan remains the live plan. A published version is a new snapshot the user has accepted |
| `board_scores.workout_count` and session history | Count for the board only |
| Engine `subject` string and `program_decisions` | The string is the in-memory subject. The table is the later durable copy of that decision |
