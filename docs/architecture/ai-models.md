# Ostin — model layer (`src/server/ai-models`)

Business code never calls Gemini (or any provider) directly. It names a **task** and calls `models.json(task, input, caller)` or `models.stream(task, input, caller)`. Adding a provider means adding one file under `providers/`; no feature code changes.

```
ai-models/
  interfaces/model-provider.ts   the shape every provider implements
  providers/gemini.ts            wraps src/server/gemini.ts (also openai.ts, anthropic.ts)
  schemas/                       structured outputs: meal-estimate, food-lookup, workout-explanation
  tasks.ts                       one policy per task
  services/model-router.ts       which provider and model serve a task, in order
  services/model-execution.ts    consent, limits, schema, tokens, timeout, failover, usage
  services/usage.ts              limit rules (pure)
  services/usage-store.ts        usage records in Postgres (ai_requests)
  index.ts                       `models`, the single entry point
```

## Tasks

| Task | Output | Personal data (needs consent) | Max output tokens | Timeout | Per-person limit | Callers |
| --- | --- | --- | --- | --- | --- | --- |
| `trainer_chat` | streamed text | yes | 4,000 | 90 s | 200 a day | `POST /api/ai/chat` |
| `meal_estimate` | `MEAL_ESTIMATE_SCHEMA` (text or photo) | yes | 600 | 45 s | 30 an hour | `POST /api/nutrition/estimate` |
| `food_lookup` | `FOOD_LOOKUP_SCHEMA` | no (food names only) | 16,000 | 45 s | none (shared, batched) | `POST /api/foods/resolve` |
| `workout_explanation` | `WORKOUT_EXPLANATION_SCHEMA` | yes | 600 | 20 s | 300 a day | AI gateway |

Calorie targets, workout progression and readiness are not model tasks. They stay in the deterministic engines; a model may only explain their result.

## Routing and fallback

- Providers with a key are tried in order: `AI_PROVIDER` first, then Gemini, OpenAI, Anthropic. Today only Gemini is configured.
- Each provider uses its default model (`GEMINI_MODEL` and so on) unless a task override is set: `<PROVIDER>_MODEL_<TASK>`, for example `GEMINI_MODEL_MEAL_ESTIMATE`.
- Inside a provider, 429 and 5xx responses are retried up to three times with backoff. If the provider still fails with an outage, overload or timeout, the next configured provider is tried. A bad request or a malformed answer is not retried elsewhere. A stream fails over only before its first text.

## Consent

Tasks marked personal data are refused with `403` and `code: "ai_consent_required"` unless `users.ai_consent_at` is set. The app then shows a consent card in place of the question box (trainer) or under the form (meal estimate). Allowing it calls `POST /api/auth/ai-consent`. Food lookup carries nothing about the person, but is still skipped for people who haven't consented; they get stored matches only.

## Usage, throttling and cost

Every model call is recorded in `ai_requests`: task, user (null for shared work), provider, model, providers failed over, input, output and total tokens, latency, outcome, and a short error code. No prompt or answer text is stored. Before a call, the shared counts are checked:

| Limit | Default | Setting |
| --- | --- | --- |
| Project-wide calls per minute | 60 | `AI_PROJECT_MAX_PER_MINUTE` |
| Project-wide tokens per UTC day | 2,000,000 | `AI_PROJECT_DAILY_TOKENS` |
| Per person, per task | see the task table | `tasks.ts` |

Set the two project limits to the Gemini project's quota and budget. A project limit answers `503` ("Ostin is busy"); a personal limit answers `429`. Rows older than 90 days are deleted by the app at most once an hour.

The table is defined in `db/schema.sql`, so it is created on the app's first query after a start. If it is ever missing, calls go ahead unrecorded with a warning in the log, and only the in-memory per-instance limits apply.
