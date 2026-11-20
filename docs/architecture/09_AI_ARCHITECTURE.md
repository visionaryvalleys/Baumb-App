# AI architecture

AI is implemented. It is not only a plan. The model is not allowed to calculate targets (`src/server/ai-models/tasks.ts` lines 6–8).

## Providers

`src/server/ai.ts` lines 52–64. Order: Gemini, OpenAI, Anthropic. `AI_PROVIDER` wins when that key exists. Otherwise the first provider with a key is used. If none have a key, AI is off.

Default model names in code, overridable by environment variables (names only, not keys):

- Gemini: `src/server/gemini.ts` line 8, default `gemini-3.8-flash`, variable `GEMINI_MODEL`.
- OpenAI: `src/server/openai.ts` line 8, default `gpt-6.1-sol`, variable `OPENAI_MODEL`.
- Anthropic: `src/server/anthropic.ts` line 9, default `claude-sonnet-5-5`, variable `ANTHROPIC_MODEL`.

Per-task overrides: `GEMINI_MODEL_MEAL_ESTIMATE` and the same pattern for other providers and tasks (`src/server/ai-models/services/model-router.ts` lines 18–19).

## Tasks

From `AI_TASKS` in `tasks.ts` line 10:

| Task | Mode | Personal data | Schema | Limit in policy |
| --- | --- | --- | --- | --- |
| `trainer_chat` | stream | yes, needs consent | none | 200 per day in the policy, plus 12 per minute on the chat route |
| `meal_estimate` | JSON | yes | `schemas/meal-estimate.ts` | 30 per hour |
| `food_lookup` | JSON | no | `schemas/food-lookup.ts` | no per-user window in the policy |
| `workout_explanation` | JSON | yes | `schemas/workout-explanation.ts` | 300 per day |

Failover: if the policy says so, the router tries the next configured provider on 429, 5xx, or timeout (`model-router.ts` lines 32–40).

## What is stored

`ai_requests` stores task, user id, provider, model, token counts, latency, and status. It does not store the prompt or the answer (`db/schema.sql` lines 112–113). Usage checks count recent rows (`usage-store.ts` lines 33–38). Rows older than 90 days are deleted from the request path, not from a scheduler.

## Privacy

Personal tasks require `ai_consent_at` (`SessionUser.aiConsent` in `auth.ts`). Chat puts user context in a block the prompt calls data, not instructions (asserted by `src/server/stage3-adversarial.test.ts`). Meal text that reaches an error reporter is dropped (`src/server/monitor.ts`).

## On-device models

`src/lib/transcribe.ts` can load `Xenova/whisper-base.en` in the browser. `src/lib/local-trainer.ts` can load a Hugging Face pipeline. `VoiceLog` and `AppDock` are not imported by any page found in this pass, so those models are **not on the mounted path**. **PARTIALLY VERIFIED.**

## Flow

```mermaid
flowchart LR
  person[Signed-in person with AI consent]
  route[Chat, meal estimate, food resolve, or gateway]
  policy[Task policy in tasks.ts]
  router[model-router.ts]
  provider[Gemini then OpenAI then Anthropic]
  check[JSON schema or stream]
  numbers[Deterministic calculator checks numbers]
  log[ai_requests metadata only]

  person --> route
  route --> policy
  policy --> router
  router --> provider
  provider --> check
  check --> numbers
  route --> log
```

If the provider call fails and no failover works, the route returns an error through `errorResponse`. The journal is not updated by the model call itself.
