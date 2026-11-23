# API contracts

Phase 1 defines contracts. It does not add routes. Existing handlers stay as they are.

## Current convention, which new routes must follow

- Auth: `getSessionUser()`. Missing session is 401 `{ "error": "Please sign in." }`.
- Cookie: `baumb_session`.
- Mutations: `assertSameOrigin`.
- SQL: parameterized `query()` in `src/server/db.ts`.
- Today's error body from `errorResponse`: `{ "error": "<message>", "code"?: "<code>" }`. Status 503 when the database is unavailable, with a fixed message and no SQL text.
- Journal write: `PUT /api/data` with `state` and `baseRevision`. Conflict is 409 and returns the current state and revision.
- User id comes from the session. A body field named `userId` is ignored.

New workout-intelligence routes, when a later phase adds them, keep that status and message behaviour. They may add `retryable` and `details` on those new paths only. They do not change the body of `/api/data` or `/api/auth/*`.

```json
{
  "error": "The programme request contains an unsupported configuration.",
  "code": "INVALID_PROGRAMME_INPUT",
  "retryable": false,
  "details": [{ "field": "training_days", "reason": "Value must be within the supported range." }]
}
```

No stack, SQL, secret, or prompt is returned. `request_id` is added only when the existing logger already has a correlation id. Phase 1 does not invent one.

## Routes that stay

| Method and path | Role |
| --- | --- |
| `GET` and `PUT /api/data` | Read and revisioned write of the whole journal, including workouts |
| `POST /api/auth/signin`, `signup`, `signout`, `GET /api/auth/me` | Session |
| `POST /api/ai/chat` | Existing chat. Not the workout decision API |
| Nutrition `/api/v1/foods`, `/api/v1/recipes`, `/api/v1/products` | Unrelated. No workout fields added |

Logging a set continues to go through `PUT /api/data`. The intelligence routes do not accept a performed set.

## Proposed routes

Not mounted. Each stays unmounted until its flag exists and is on. Authorization is the session user. Pagination is keyset (`limit`, `after`), with a cap of 50. Timeout is the existing request timeout. Rate limits use `src/server/rate-window.ts`; the numeric cap is chosen with the route, not in this phase. Audit is a row in `workout_intelligence.program_decisions` or `ai_requests`, not a new log format.

### `GET /api/v1/workout-intelligence/muscles`

- Flag: `workout_intelligence.knowledge_read`.
- Auth: signed in.
- Query: optional `after`, `limit`.
- Response: `{ "items": [{ "id", "code", "name", "reviewStatus", "knowledgeVersion" }], "next": "<id or null>" }`.
- Only `review_status = approved`. Draft claims are omitted.
- Errors: 401, 404 when the flag is off (the route behaves as absent), 503 retryable when Postgres is down.
- Idempotency: not a mutation.

### `POST /api/v1/workout-intelligence/programme-drafts`

- Flag: `workout_intelligence.programme_draft`.
- Auth: signed in. Same origin.
- Header: `Idempotency-Key`. A repeat with the same key and the same user returns the original draft and does not create a second one.
- Body: `{ "goalId": "<journal goal id>" }`. Profile is loaded from the journal, not from the body.
- Response: `{ "draftId", "status": "draft", "ruleVersion", "knowledgeVersion", "sessions": [], "warnings": [], "missingData": [] }`.
- The handler calls `src/engine/workout` and `src/calculations/workout.ts`. It does not call a model to fill sets.
- Errors: 400 `INVALID_PROGRAMME_INPUT`, 409 when the idempotency key was reused with a different body, 503 retryable.
- This response does not write `state_json.plans`.

### `POST /api/v1/workout-intelligence/programme-drafts/{id}/accept`

- Flag: `workout_intelligence.programme_draft`.
- Auth: signed in, and the draft's `user_id` is the session user. Anyone else's id is 404.
- Header: `Idempotency-Key`.
- Response: `{ "programVersionId", "status": "published" }`.
- The published version is immutable. Acceptance writes a new journal plan revision through the same `baseRevision` check as `PUT /api/data`. A 409 returns the current journal and does not publish a second copy.
- Reject is `POST .../{id}/reject` and stores the rejection. It does not change the live plan.

### `POST /api/v1/workout-intelligence/decisions/{id}/respond`

- Flag: `workout_intelligence.adaptation`.
- Body: `{ "response": "accept" | "reject" }`.
- The decision row is already computed. This route records the user's answer. It does not recompute, and it does not change logged sets.
- 404 when the decision is not owned by the session user.

### Explanation

No new chat route. When `workout_intelligence.ai_explanation` is on, the draft response may include `explanation` from the existing model client, using the structured draft as the only facts. If the model errors, times out, or returns a shape that fails validation, the draft is still returned and `explanation` is the deterministic `reasonCodes` text. `ai_consent_at` must be set, which is the current consent rule.

## Deprecation

`/api/data` and the current workout pages are not deprecated. `/api/v1/workout-intelligence/*` is the only new surface, and it is additive.
