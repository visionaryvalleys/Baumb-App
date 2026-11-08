# Ostin — AI gateway and workout intelligence foundation

This describes the shared foundation that every AI request and every workout sub-engine runs on. It is written from the code in `src/engine/workout/` and `src/server/ai-gateway/`.

## Principles

- **The engine decides, the model explains.** A deterministic sub-engine produces the decision. A model (Gemini by default) may only explain it. The validator rejects an explanation that quotes a number the decision does not contain, makes a banned claim, or argues for progressing when safety blocked it. A rejected or missing explanation is replaced by one built from the reason codes. The decision itself is never edited by a model.
- **Identity comes from the session.** The user is always `getSessionUser()`. A `user_id` (or `userId`, `uid`, `account_id`) anywhere in a request is rejected. A `session_id` is accepted only if it is a workout in that person's own stored journal.
- **Context is built on the server** from the stored journal (`user_data.state_json`), never from context the phone sends.
- **Consent.** The journal is sent to a model only when `users.ai_consent_at` is set. Without it the answer comes from rules alone.
- **Deterministic.** Engines receive `now` and never read a clock. The same engine version, context and payload produce the same output and the same input hash.
- **Missing is not zero.** Absent data is listed in `missing_data` and lowers confidence; it is never filled in.

## Request flow

1. The app sends an authenticated request. The route checks the session and same-origin JSON.
2. `handleGatewayRequest` validates the body (`request.ts`) and applies per-user limits (20 a minute, 300 a day).
3. `orchestrate` picks the sub-engine for the request type. With no engine registered it answers `unavailable` without reading the journal.
4. `loadGatewayContext` reads the journal, its revision and AI consent for the session user, checks session ownership, and builds the `WorkoutUserContext`.
5. `runEngine` validates the payload, runs the engine, enforces the shared rules and stamps versions, the input hash and expiry.
6. With consent and a configured model, the model layer (`src/server/ai-models`, task `workout_explanation`) asks for a structured explanation, failing over to the next configured provider on an outage. The validator accepts it or the rule-based explanation is used.
7. One audit event is recorded and the response is returned.

## Endpoints

| Endpoint | Status |
| --- | --- |
| `GET /api/v1/ai/status` | Live. Signed-in only. Lists request types, whether each is available, and the configured providers by name. Never keys or environment variables. |
| `POST /api/v1/ai/recommendations`, `POST /api/v1/ai/analyze` | Added with the first sub-engine. |
| `GET /api/v1/ai/decisions`, `POST /api/v1/ai/feedback` | Added once the `workout_decisions` table is applied. |
| `POST /api/v1/ai/chat` | Added when chat moves onto the gateway. `POST /api/ai/chat` keeps working unchanged until then. |

### Request

```json
{
  "request_type": "workout_recommendation",
  "context": { "session_id": "<workout id from the journal>", "exercise_id": "bench-press", "date": "2026-11-05" },
  "message": "Should I increase my weight?"
}
```

- `request_type`: `chat`, `workout_recommendation` (needs `exercise_id`), `workout_analysis` (needs `session_id`).
- `exercise_id` must be a catalogue id (`src/lib/exercises.ts`). `date` later than the person's today is ignored.
- `message` is optional except for chat, at most 2,000 characters. Unknown fields are rejected.

### Response

```json
{
  "request_id": "…",
  "gateway_version": 1,
  "request_type": "workout_recommendation",
  "status": "ok",
  "message": null,
  "decision": { "…engine-specific…": "…" },
  "explanation": "…",
  "follow_up_question": null,
  "explanation_source": "model",
  "reason_codes": ["top_of_range"],
  "confidence": { "level": "moderate", "reasons": ["effort_unknown"], "to_improve": ["effort"] },
  "missing_data": ["effort"],
  "safety": { "status": "clear", "reason_codes": [] },
  "decision_id": null,
  "versions": { "engine": 1, "rule": 1, "context": 1 }
}
```

`status` is `ok`, `insufficient_data`, `blocked` or `unavailable`. `message` explains an unavailable result. `decision_id` is filled once decisions are persisted. Errors use the existing `{ "error": "…" }` shape: 400 invalid request, 401 not signed in, 404 session not in the journal, 429 rate limit.

## Standard units, enums and validation

| Quantity | Unit | Bounds |
| --- | --- | --- |
| Load | kilograms (`toKg` converts pounds) | 0–1,000 kg |
| Repetitions | whole number | 0–100 (0 is not a working set) |
| RIR / RPE | half steps | RIR 0–10, RPE 1–10; RIR 0 ≈ RPE 10 |
| Duration | minutes on a workout | 0–600 |
| Rest | seconds | 0–3,600 |
| Dates | local `YYYY-MM-DD` | real calendar dates only |
| Instants | UTC epoch milliseconds | — |
| Time zones | IANA names | must be known to the runtime |

Enums live in `enums.ts`: engine ids (`exercise`, `progression`, `volume`, `recovery`, `planning`), engine statuses, decision actions (including a mapping from the existing `suggestNextLoad` actions), safety statuses, reason codes, missing-data keys and age bands.

Validation (`validation.ts`) returns `{ ok, value, warnings }` or `{ ok: false, issues }`. Out-of-range values are rejected, never clamped. A bad effort value is dropped with a warning; RIR and RPE that disagree by more than one point are both distrusted. A malformed workout in a journal is skipped and counted, never repaired. Free-text notes are not carried into the context.

## Shared user context

`buildWorkoutUserContext(journal, { asOf, historyDays })` returns, at `CONTEXT_VERSION = 2`:

- **profile**: age band (not age), sex, height, latest body weight, unit system, experience, goal, days per week, session minutes, split, training place, equipment.
- **constraints**: saved injuries and conditions, injury day, vacation, and the catalogue ids they rule out (from `healthConstraints`).
- **plan**: the plan active on the date and whether it is a calorie deficit.
- **readiness**: from `calculateReadiness`.
- **nutrition**: logged days, intake ratio and low-fuel flag from `calculateIntakeImpact`.
- **history**: validated workouts in the window (default 90 days), sorted by date and id.
- **dataQuality**: missing data, rejected and future workouts, working sets, and how many carry effort.

An encrypted journal, a non-journal, or a bad date returns a reason instead of a context.

## Sub-engine contract

An engine implements `SubEngine<P, D>`: an id, `version`, `ruleVersion`, optional `ttlMs`, `validatePayload` and `evaluate`. `runEngine` enforces for every engine:

- `ok` must carry a decision; `unavailable` must not.
- A `blocked` or `refer` safety status must block the result.
- Reason codes, missing data and confidence reasons are sorted and deduplicated.
- A crash is reported as an issue, not thrown.

Engines are registered in `createEngineRegistry` in `src/server/ai-gateway/index.ts`. Unknown ids, duplicates and non-positive versions are refused.

## Decision history

`decision-history.ts` defines the record kept for each decision and its lifecycle:

`proposed → accepted | edited | rejected | expired | superseded`, then `accepted | edited → completed | expired | superseded`.

People may set `accepted`, `edited`, `rejected` and `completed` (with an optional note up to 500 characters); `expired` and `superseded` are set by the system. Each record carries the engine, engine and rule versions, context version, input hash, journal revision, a reduced input snapshot (history reduced to workout ids) and the full output. The idempotency key is `engine:vN:rN:inputHash`, so re-running the same input finds the same record.

### Persistence (pending approval)

Decisions are not stored yet. The planned table is server-only so a device cannot rewrite history:

```sql
CREATE TABLE IF NOT EXISTS workout_decisions (
  id               UUID PRIMARY KEY,
  user_id          UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  engine           TEXT NOT NULL,
  engine_version   INT NOT NULL CHECK (engine_version >= 1),
  rule_version     INT NOT NULL CHECK (rule_version >= 1),
  context_version  INT NOT NULL CHECK (context_version >= 1),
  subject          TEXT,
  input_hash       TEXT NOT NULL,
  idempotency_key  TEXT NOT NULL,
  journal_revision INT,
  input_snapshot   JSONB NOT NULL,
  output           JSONB NOT NULL,
  status           TEXT NOT NULL DEFAULT 'proposed'
                   CHECK (status IN ('proposed', 'accepted', 'edited', 'rejected', 'completed', 'expired', 'superseded')),
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at       TIMESTAMPTZ,
  expires_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS workout_decisions_idempotency ON workout_decisions (user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS workout_decisions_user_engine ON workout_decisions (user_id, engine, created_at DESC);
```

It is applied to `db/schema.sql` only after it has been tried on a Neon branch with approval. Until then, audit events are written as one structured log line (`[ai-gateway] …`) with no message text and a one-way reference instead of the user id.

## Files

| Path | Responsibility |
| --- | --- |
| `src/engine/workout/units.ts` | Canonical units, bounds, conversions, date and zone checks |
| `src/engine/workout/enums.ts` | Engine ids, statuses, actions, reason codes, missing-data keys |
| `src/engine/workout/validation.ts` | Set, exercise and workout validation; journal reader |
| `src/engine/workout/context.ts` | `WorkoutUserContext` and its builder |
| `src/engine/workout/contract.ts` | Engine input/output, canonical hashing, runner, registry |
| `src/engine/workout/decision-history.ts` | Decision records, lifecycle, idempotency, status updates |
| `src/server/ai-gateway/request.ts` | Gateway request contract |
| `src/server/ai-gateway/context.ts`, `context-loader.ts` | Server-side context, ownership and consent |
| `src/server/ai-models/*` | The model layer: tasks, providers, schemas, routing, usage limits (see `docs/architecture/ai-models.md`) |
| `src/server/ai-gateway/validator.ts` | Explanation schema, checks and rule-based fallback |
| `src/server/ai-gateway/orchestrator.ts` | The request plan: engine, explanation, validation, audit |
| `src/server/ai-gateway/status.ts`, `index.ts` | Capabilities and the single entry point |
| `src/app/api/v1/ai/status/route.ts` | `GET /api/v1/ai/status` |

`npm test` covers all of the above with fixtures and a stub engine; no test touches the database or a model.
