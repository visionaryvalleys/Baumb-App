# Ostin — current system audit (Milestone 1)

Audited 5 November 2026 from the code on `main` plus the uncommitted Stage 3 work, and from read-only aggregate queries on the production Neon branch. No personal data was read.

## Shape of the system

Ostin is one Next.js 16 web application, not a React Native or Expo app. Pages (`src/app/**`) and server routes (`src/app/api/**`) live in the same codebase and deploy together to Vercel. Server code is in `src/server`, deterministic calculations in `src/calculations` (shared with the browser), and the new workout foundation in `src/engine/workout` and `src/server/ai-gateway`.

| Area | Where |
| --- | --- |
| Authentication | `src/server/auth.ts` (scrypt password hash, `baumb_session` httpOnly cookie, sessions table), Google sign-in in `src/server/google.ts`, password reset in `src/server/password-reset.ts` |
| Request helpers | `src/server/http.ts` (same-origin check, size-limited JSON, error mapping), `src/server/limits.ts` (in-memory limits, semaphore, LRU cache) |
| Journal | `GET`/`PUT /api/data`: the whole account document in `user_data.state_json` with an optimistic `revision`; may be device-encrypted |
| Foods | `src/server/foods.ts`, `src/server/food-ai.ts`, `GET /api/foods`, `POST /api/foods/resolve` |
| Gallery, music, photos, leaderboard | `src/server/gallery.ts`, `music.ts`, `photos.ts`, their routes |
| AI | `src/server/ai.ts` and the provider adapters `gemini.ts`, `openai.ts`, `anthropic.ts` |

## AI today

| Feature | Route | Sent to the model | Output |
| --- | --- | --- | --- |
| Trainer chat | `POST /api/ai/chat` | Up to 12 turns plus a summary of the person's data written by the device (≤ 8,000 characters) | Streamed text, no schema |
| Meal estimate | `POST /api/nutrition/estimate` | The meal description and/or photo | JSON schema, checked against Atwater arithmetic |
| Food lookup | `POST /api/foods/resolve` | Food phrases and candidate foods | JSON schema, checked by `validateAiFood`; stored for all users |
| Offline trainer | Browser only (`src/lib/local-trainer.ts`) | Nothing leaves the device (SmolLM2-135M) | Text |
| Voice input | Browser only (`src/lib/transcribe.ts`) | Nothing leaves the device (Whisper base) | Text |

The model never receives tools or database access. Provider adapters retry 429/5xx up to three times.

### Gaps against the model-router requirements

- One model per deployment serves every task; there is no per-task model choice.
- Schemas are written inside each feature; chat has none.
- No token or cost tracking; provider usage figures are discarded.
- Rate limits live in each server instance's memory, so they are not shared and reset on cold start; nothing protects the project-wide Gemini quota.
- Which model produced an answer is not recorded.
- Fallback differs per feature, and there is no failover between providers.

## Deterministic logic

Calorie targets (`targets.ts`, `energy.ts`, `nutrition.ts`), progression (`workout.ts`, `strength-progress.ts`), readiness (`recovery.ts`), health constraints (`health.ts`), trends and projections (`trend.ts`, `projection.ts`, `progress-report.ts`) all run in the browser. The server stores the journal and checks only its shape, so it cannot yet verify a proposed plan change.

## Database (Neon, production)

13 users, 12 journals (1 device-encrypted), 920 foods, 0 AI-added foods, 0 food phrase keys.

Tables: `users`, `sessions`, `user_data`, `foods`, `food_keys`, `board_scores`, `board_award`, `follows`, `gallery_posts`, `gallery_media`, `gallery_comments`, `music_tracks`, `music_playlists`, `music_playlist_tracks`, `password_resets`. No relational workout or nutrition tables; no AI, audit, usage or knowledge tables. Installed extensions: `plpgsql` only (pgvector available, not enabled).

`db/schema.sql` is one idempotent file the app runs on its first query in each process; there is no migration history. The only login role is the owner role, which the app needs because it runs DDL at startup. The connection disables TLS certificate verification (`rejectUnauthorized: false`).

## Security and governance

| Requirement | Status |
| --- | --- |
| Authentication | Met |
| Authorisation (ownership) | Met: every route scopes by the session user |
| Server-side API keys | Met |
| Parameterised queries | Met |
| Least privilege | Not met: owner role at runtime; TLS certificate not verified |
| Allowlisted AI tools | Not applicable yet (no tools) |
| Data minimisation | Gap: the chat summary includes first name, age and exact weights, written by the device |
| AI audit | Gap: nothing recorded for chat, meal estimate or food lookup |
| Data deletion | Met: account deletion cascades and removes photos and gallery media |
| Medical safety | Prompt rules in chat; constraints exist in `health.ts` but are not enforced on AI output |
| Abuse prevention | Partly met: validation present, limits per instance only |

### Findings needing decisions

1. 6 of 13 accounts have no recorded AI consent (created before the consent checkbox), and no existing AI route checked consent.
2. The privacy notice describes meal estimates but not trainer chat, which sends profile, plan, weight, food, sleep, steps and workouts to the model provider.
3. Food lookup stores AI-estimated foods in the shared catalogue without review.
4. The server cannot read encrypted journals, so server-built AI context is unavailable to those accounts.

## Mapping to the target structure

| Target | Current |
| --- | --- |
| `modules/auth`, `users` | `src/server/auth.ts`, `google.ts`, `password-reset.ts`, `src/app/api/auth/**` |
| `modules/workouts`, `nutrition` | The journal (`/api/data`); foods in `src/server/foods.ts`, `food-ai.ts` |
| `ai/gateway`, `orchestrator`, `context`, `validation`, `decisions` | `src/server/ai-gateway`, `src/engine/workout` |
| `ai/models` | `src/server/ai-models` over the existing adapters (added after this audit; see `ai-models.md`) |
| `ai/knowledge`, `evaluation` | Not started |
| `engines/*` | `src/calculations`, `src/engine/workout` |
| `database/migrations` | `db/schema.sql` |
| `tests/*` | Co-located `*.test.ts` (Vitest) |
