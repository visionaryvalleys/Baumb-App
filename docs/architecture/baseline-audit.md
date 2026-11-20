# Ostin baseline audit

Inspected 16 November 2026 from the source on branch `audit/baseline` at commit `4b73ba0` (`Open activity from Home, keep the bottom bar on Home, and let a board name be reported.`). This is a read of the repository. It does not query Neon, list Vercel environment values, or print secrets.

Ostin is one Next.js website. Pages and API routes deploy together. The phone column is at most 480px wide.

## Frontend

Screens, components, navigation, and state.

### Screens

Public pages do not require the session cookie. Signed-in pages live under `src/app/(app)` and are wrapped by `AppShell`.

| Route | Title | Role |
| --- | --- | --- |
| `/` | Ostin | Splash. Signed-in visitors go to `/dashboard`; others go to `/signin`. |
| `/signin` | Sign in | Email and password. |
| `/signup` | Create account | Name, email, password, age and AI consent. |
| `/forgot` | Reset password | Asks for the account email. |
| `/reset` | New password | Completes a reset. |
| `/privacy`, `/terms`, `/disclaimer` | Legal | Public notices. |
| `/onboarding` | Build your plan | First plan. Open even before onboarding is finished. |
| `/dashboard` | Dashboard | Home. |
| `/workouts` | Workouts | Week and past sessions. |
| `/workouts/new` | Let's workout | Start a session. |
| `/workouts/today` | Today | Session in progress. |
| `/workouts/after` | After the workout | Close the session. |
| `/workout` | — | Redirects to `/workouts/new`. |
| `/nutrition` | Nutrition | Food search, meals, recipes, products. |
| `/activity` | Activity | Steps, energy, recovery. |
| `/progress` | Progress | Streak, measurements, photos, trends. |
| `/calendar` | Calendar | Calendar and review. |
| `/review` | — | Weekly review. Can link to `/plan`. |
| `/plan` | My Plan | Current plan. Can link to `/profile`. |
| `/vacation` | Vacation | Time away. |
| `/profile` | Profile | Name and body fields. |
| `/settings` | Settings | Account, password, delete account. |
| `/board` | Board | Leaderboard. |
| `/game` | Game | Journey map. Links to `/board`. |
| `/exercises` | Exercises | Exercise library. |
| `/transformation` | Transformation | Projection. |

`/game`, `/exercises`, `/transformation`, `/board`, and `/review` exist. Home does not link to them.

### Navigation

`src/proxy.ts` sends a request with no `baumb_session` cookie to `/signin`, except `api`, Next static files, `signin`, `signup`, `forgot`, `reset`, `privacy`, `terms`, `disclaimer`, and paths with a file extension. The cookie check is only a gate. Each API route checks the session itself.

`AppShell` (`src/components/app-shell.tsx`):

- Home is exactly `/dashboard`. Other signed-in pages show a back arrow to `/dashboard`.
- The menu lists Profile and Settings, plus sign out.
- Until onboarding is done, every signed-in page except `/onboarding` and `/settings` shows the onboarding gate. Sample data can be loaded locally from that gate.
- A locked journal shows `JournalLock` instead of the page.
- The bottom bar (`AppTabBar`) renders only when the path is `/dashboard`: Session → `/workouts/new`, Home → `/dashboard`, Meals → `/nutrition`.

Home (`src/components/home-dashboard.tsx`) links to `/profile` (avatar), `/progress` (streak), `/workouts` (plan card and Workouts tile), `/workouts/new` (Start Session), `/nutrition` (Log Meal and Meals tile), `/activity` (Log Activity, from `HomeActivity`), and `/progress` again (Progress tile). The bell opens notifications; its settings link goes to `/settings`.

Further links: nutrition vacation card → `/vacation` and `/activity`; progress opening estimate → `/calendar?line=1`; review → `/plan`; plan → `/profile`; game → `/board`.

These components are in the tree and are not mounted by the current shell: `HomeArchive`, `MotionHome`, `AppDock`, `VoiceLog`. `Trainer` still links to `/trainer`, and there is no `/trainer` page.

### State

The journal is one `AppState` document (`src/lib/types.ts`), held in the browser by `src/lib/store.ts` (`useSyncExternalStore`, local key `baumb:v2`, legacy key `pulse:v1`). It holds profile, plan, workouts, meals, activity, recovery, weigh-ins, settings, and related records.

`src/lib/session.ts` loads that document from `GET /api/data` and writes it back with `PUT /api/data` after an 800ms delay. The server copy is `user_data.state_json` with an integer `revision`. A save that loses the revision race is rejected so two devices do not silently overwrite each other. The browser keeps `baumb:rev:<userId>` and `baumb:dirty:<userId>`.

A journal may be stored as a device envelope. Until this browser unlocks it, the shell shows the lock and does not render the page. The key stays on the device (`src/lib/journal-crypto.ts`).

Deterministic numbers (targets, energy, workout progression, readiness, health constraints, trends, projections, recipe and product math) run in `src/calculations` and `src/engine`. The server stores the journal and checks its shape. It does not recompute the plan.

## Backend

APIs, services, and business logic. Route handlers are in `src/app/api`. Services are in `src/server`. Identity for a signed-in call comes from `getSessionUser()`, not from a client-supplied user id.

### Account and journal

| Method | Path | Behaviour |
| --- | --- | --- |
| POST | `/api/auth/signup` | Creates the user and a session. |
| POST | `/api/auth/signin` | Checks the password and starts a session. |
| POST | `/api/auth/signout` | Deletes the session. |
| GET | `/api/auth/me` | Returns the session user. |
| POST | `/api/auth/password` | Changes the password. |
| DELETE | `/api/auth/account` | Deletes progress photos, then the user row. |
| POST | `/api/auth/ai-consent` | Records AI consent. |
| POST | `/api/auth/recover` | Starts a password reset. |
| POST | `/api/auth/recover/arrive` | Marks the reset link as opened. |
| POST | `/api/auth/recover/verify` | Checks the one-time code. |
| POST | `/api/auth/recover/password` | Sets the new password. |
| GET | `/api/auth/google` | Starts Google sign-in when both Google variables are set. |
| GET | `/api/auth/google/callback` | OAuth return. |
| GET | `/api/auth/google/pending` | In-progress Google handoff. |
| POST | `/api/auth/google/finish` | Completes Google sign-in. |
| GET, PUT | `/api/data` | Reads and writes the journal document. |
| GET | `/api/photos/[id]` | Reads one progress photo for the signed-in owner. |

### Foods, recipes, products

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | `/api/foods` | Legacy shared food list (`public.foods`). |
| POST | `/api/foods/resolve` | Matches phrases, then asks AI for misses and saves a private provisional food. |
| GET | `/api/v1/foods` | The signed-in person's foods. |
| POST | `/api/v1/foods` | Creates a private food. |
| GET | `/api/v1/foods/search` | Search. Exact alias, then prefix, word-start, contains, then trigram similarity. Own foods win ties. Limit 25. |
| GET | `/api/v1/foods/nutrients` | Nutrient catalogue. |
| GET, PATCH, DELETE | `/api/v1/foods/[id]` | One food, visible only when it is a shared active food or owned by the caller. |
| GET, POST | `/api/v1/recipes` | List and create. |
| POST | `/api/v1/recipes/calculate` | Preview. Calculator version `recipe-1`. |
| GET, PATCH, DELETE | `/api/v1/recipes/[id]` | Read, new version, archive. |
| GET, POST | `/api/v1/products` | List and create. |
| GET | `/api/v1/products/search` | Search this person's products. |
| GET | `/api/v1/products/barcode/[gtin]` | Lookup by GTIN for this person. |
| POST | `/api/v1/products/label-read` | Gemini proposes label numbers. Nothing is stored until the person confirms them. |
| GET, DELETE | `/api/v1/products/[id]` | One product, or retire it. |
| POST | `/api/v1/products/[id]/labels` | Saves a confirmed label version. |

Reference foods are loaded by `ensureReferenceFoods()` from `src/data/indian-foods.json` (920 ICMR-NIN dishes) and `src/data/ifct2017-raw.json` (539 IFCT 2017 raw foods). Inserts are idempotent. Oils T001–T014 keep a null calorie because the source leaves energy blank. A missing nutrient is stored as absent, not as zero.

A food, recipe, or product one person adds is visible only to that person. Shared rows are the recorded reference foods (`owner_user_id` null and `status = active`).

### Leaderboard and AI routes

| Method | Path | Behaviour |
| --- | --- | --- |
| GET, POST | `/api/leaderboard` | Standings and the caller's score. |
| POST | `/api/leaderboard/report` | Hides a display name for the reporter and emails a review link. Limit 10 per hour. |
| GET | `/api/leaderboard/report/approve` | A valid token hides that same name for everyone. |
| POST | `/api/nutrition/estimate` | Meal estimate. Typed macros skip the model. |
| GET, POST | `/api/ai/chat` | Trainer chat status and streamed reply. |
| GET | `/api/v1/ai/status` | Whether a model provider is configured. |

`src/server/ai-gateway` can run the workout and nutrition engines and then ask a model only to explain the result. No route currently calls `handleGatewayRequest`. The public AI routes above call the model layer directly.

Mail (`src/server/mail.ts`) uses Resend. Password reset and board reports throw 503 when `RESEND_API_KEY` or `EMAIL_FROM` is missing. The board report checks mail before inserting a row.

## Database

Tables, relations, indexes, and migrations. Source of truth: `db/schema.sql`. There is no migration history and no migration runner. `src/server/db.ts` runs the whole file once per process, on the first query, with `CREATE … IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS`. The runtime role must be allowed to run that DDL.

Postgres row-level security is not declared. Ownership is enforced in the SQL each route runs.

Removing a `CREATE TABLE` from this file does not drop a table that already exists. Gallery, follows, and music tables are no longer created here. This inspection did not check whether older copies remain in Neon.

### Public tables

| Table | Relations and indexes |
| --- | --- |
| `users` | Email unique. Partial unique index `users_google_sub` where `google_sub` is not null. Password hash may be null (Google-only accounts). |
| `sessions` | `user_id` → `users` on delete cascade. Index `sessions_user_id`. Primary key is the SHA-256 of the cookie token. |
| `user_data` | One JSON document per user. `user_id` → `users` on delete cascade. `revision` starts at 1. |
| `foods` | Legacy shared catalogue. Left in place. Not the nutrition schema. |
| `food_keys` | `food_id` → `foods`. Index `food_keys_food_id`. |
| `board_scores` | One row per user, cascade delete. |
| `board_award` | Single row, `id = 1`. |
| `board_reports` | Reporter and reported user both cascade. Unique `token_hash`. Index `board_reports_reported`. |
| `password_resets` | `user_id` cascade. Unique `ticket_hash`. Index `password_resets_user`. Codes stored as hashes. |
| `ai_requests` | Optional `user_id` cascade. Status `pending`, `ok`, or `failed`. Indexes `ai_requests_created` and `ai_requests_user_task_created`. No prompt or answer text. Rows older than 90 days are deleted by the app. |

### `nutrition` schema

`CREATE EXTENSION IF NOT EXISTS pg_trgm` supports the trigram indexes.

| Table | Relations and indexes |
| --- | --- |
| `nutrition.food_sources` | Publisher of a number. Kind is one of `reference_table`, `derived`, `user_entry`, `ai_estimate`, `product_label`, `recipe`. |
| `nutrition.nutrients` | Code, unit (`kcal`, `g`, `mg`, `ug`), display places, required flag. |
| `nutrition.foods` | Optional `owner_user_id` cascade. `source_id` → `food_sources`. Unique `legacy_id`. Indexes `nutrition_foods_owner`, `nutrition_foods_source_ref`. Status `active`, `provisional`, `retired`. |
| `nutrition.food_aliases` | `food_id` cascade. Unique `(food_id, alias_key)`. B-tree `nutrition_food_aliases_key`. GIN `nutrition_food_aliases_trgm`. |
| `nutrition.food_nutrient_facts` | Food cascade, nutrient code, optional source and creator. Unique current fact per food and nutrient where `valid_to` is null. Index `nutrition_food_nutrient_food`. A correction closes the old row and inserts a new one. |
| `nutrition.food_portions` | Food cascade. Index `nutrition_food_portions_food`. Unique live label per food where `retired_at` is null. |
| `nutrition.recipes` | Optional owner cascade. Unique `(family_id, version)`. Index `nutrition_recipes_owner`. Editing inserts the next version and archives the old row. |
| `nutrition.recipe_ingredients` | Recipe cascade, food, optional portion. Index on `(recipe_id, sequence_number)`. |
| `nutrition.recipe_yields` | One row per recipe, cascade. |
| `nutrition.recipe_nutrition_snapshots` | Recipe cascade. Index `(recipe_id, calculated_at DESC)`. Inputs kept as JSON so later fact changes do not rewrite a logged meal. |
| `nutrition.brands` | Owner cascade. Unique `(owner_user_id, normalized_name)`. |
| `nutrition.products` | Owner cascade, brand. Indexes `nutrition_products_owner` and GIN `nutrition_products_name_trgm`. |
| `nutrition.product_barcodes` | Product and owner cascade. Unique `(owner_user_id, gtin)`. GTIN stored as text. |
| `nutrition.product_label_versions` | Product cascade. Unique `(product_id, version)`. Index `(product_id, version DESC)`. |
| `nutrition.product_nutrient_facts` | Label version cascade, nutrient code. Unique `(label_version_id, nutrient_code)`. |

Nutrient values are `NUMERIC`. The app keeps decimal strings and rounds only for display (`src/calculations/decimal.ts`).

## Authentication

Login, registration, tokens, and sessions. Implementation: `src/server/auth.ts`, `src/server/google.ts`, `src/server/password-reset.ts`, `src/lib/auth-validation.ts`.

Registration requires a name, a normalised email, a password of 8 to 128 characters with at least one letter and one number, a matching confirmation, age confirmation, and AI consent. The age checkbox and the AI consent checkbox are both required. The password is stored as `scrypt$N$r$p$salt$hash` (`N = 16384`, `r = 8`, `p = 1`, 64-byte key). Comparison uses `timingSafeEqual`.

Sign-in checks that hash and calls `startSession`. The cookie value is 32 random bytes, base64url. Only its SHA-256 is stored in `sessions.token_hash`. The cookie `baumb_session` is `httpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` when `NODE_ENV` is `production`. It expires in 30 days. `getSessionUser()` accepts the cookie only when that hash matches a session whose `expires_at` is still in the future. Sign-out deletes that session row and the cookie.

Google sign-in is implemented (`/api/auth/google` and the callback). The sign-in form no longer shows a Google button. If `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is empty, the start route redirects back with Google unavailable. A Google-only account has a null `password_hash`.

Password reset stores the code and the link ticket as hashes. Attempts are counted on the reset row. Sending the message requires Resend. The message goes to the account email.

There is no bearer token and no JWT. The browser session module (`src/lib/session.ts`) only reflects what `/api/auth/me` and `/api/data` return.

## AI

Workout, nutrition, and external model integrations.

Allowed model jobs are declared in `src/server/ai-models/tasks.ts`. Calorie targets, progression, and readiness stay in the deterministic engines. A model may explain a result. It is not given tools or database access.

| Task | Mode | Personal data | Limit | Timeout | Max output |
| --- | --- | --- | --- | --- | --- |
| `trainer_chat` | Stream, no schema | Yes, consent required | 200 / person / day | 90s | 4,000 tokens |
| `meal_estimate` | JSON schema | Yes, consent required | 30 / person / hour | 45s | 600 tokens |
| `food_lookup` | JSON schema | No (the phrase only) | No per-person cap | 45s | 16,000 tokens |
| `workout_explanation` | JSON schema | Yes | 300 / person / day | 20s | 600 tokens |

Provider order is Gemini, then OpenAI, then Anthropic (`src/server/ai.ts`). `AI_PROVIDER` wins when that key is set. Failover runs only when another provider key exists. Defaults: `GEMINI_MODEL` `gemini-3.8-flash`, `OPENAI_MODEL` `gpt-6.1-sol`, `ANTHROPIC_MODEL` `claude-sonnet-5-5`. Food effort defaults to medium, chat effort to low. Meal estimate effort is fixed at low.

Project ceilings, read from `ai_requests` so they are shared across instances (`src/server/ai-models/services/usage.ts`): `AI_PROJECT_MAX_PER_MINUTE` default 60, `AI_PROJECT_DAILY_TOKENS` default 2,000,000. `AI_MAX_CONCURRENCY` (default 8) caps in-flight calls inside one process. Chat streams use `AI_MAX_STREAMS` (default 32) in that process.

Food lookup saves an AI proposal as a provisional food owned by the caller (`source` `ai`, state `as_served`). It is not added to the shared catalogue. Label reading proposes numbers and does not store them until the person confirms each one.

On-device code exists and does not call these routes: `src/lib/local-trainer.ts` (SmolLM) and `src/lib/transcribe.ts` (Whisper), through `@huggingface/transformers`. The current shell does not mount the voice or trainer UI that would start them.

Each model call can insert an `ai_requests` row: task, user, provider, model, token counts, latency, and a short error code. Prompt and answer text are not stored.

## Security

Secrets, permissions, and access controls.

| Control | Where it stands |
| --- | --- |
| Session | `httpOnly` cookie, token stored only as SHA-256, 30-day expiry. |
| Authorisation | Routes take the user from `getSessionUser()` and scope SQL with that id. |
| Cross-site mutations | `assertSameOrigin` requires a matching `Origin` host and `application/json`. |
| Body size | `readJson` rejects bodies over the route's byte cap. |
| Passwords | scrypt, timing-safe compare. Reset codes and board-report tokens stored as hashes. |
| Sign-in and sign-up limits | Fixed window in process memory (`rateLimit`), keyed by the forwarded client address. |
| AI limits | Project rate and daily tokens in `ai_requests`. Per-person task windows in that table. Extra in-process semaphores. |
| Queries | Parameterised. No string-built SQL from request text was found in the route layer. |
| Secrets | Read from `process.env` on the server. None of the provider keys are `NEXT_PUBLIC_`. |
| Account deletion | Deletes owned photos, then `DELETE FROM users`. Child rows that reference `users` use `ON DELETE CASCADE`. |
| Database privilege | The app role runs DDL on startup. That is broader than a read/write role. |
| TLS to Postgres | Non-local pools set `rejectUnauthorized: false` (`src/server/db.ts`). |
| Row-level security | Not enabled. A direct connection can read every row the role can see. |
| Board names | A report hides one display name. It does not block the account. Changing the name starts a new visible name. `nameDiscouraged` warns and does not reject. |
| Medical limits | `src/calculations/health.ts` constrains the deterministic plan. Model output is schema-checked for meal, food, and explanation tasks. Chat is free text. |

Environment names the server reads: `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `AI_PROVIDER`, `AI_FOOD_EFFORT`, `AI_CHAT_EFFORT`, `AI_MAX_CONCURRENCY`, `AI_MAX_STREAMS`, `AI_PROJECT_MAX_PER_MINUTE`, `AI_PROJECT_DAILY_TOKENS`, `RESEND_API_KEY`, `EMAIL_FROM`. `.env.example` documents the first group. It does not list Resend or the project AI ceilings. This audit did not read `.env.local` or the Vercel environment.

Progress photos use Cloudflare R2 when all four `R2_*` variables are set. Otherwise the photo bytes stay out of object storage. Label images are not stored; `label_image_ref` is a column, not a saved file from the current label flow.

## Infrastructure

Vercel, Neon, and environment configuration, as declared in the repo.

The app is a Next.js 16 project (`next.config.ts`). `serverExternalPackages` lists `pg`, `@aws-sdk/client-s3`, `onnxruntime-node`, and `sharp`. Dev origins allow private LAN addresses. Scripts: `next dev`, `next build --webpack`, `next start`, `eslint`, `vitest run`. There is no `vercel.json` in the repo.

The documented production host is the Vercel project `baumb-app` at `https://baumb-app.vercel.app` (`docs/ostin-backend-and-ui-report.md`). This inspection did not call Vercel and does not record which variables are currently set there.

Neon is the Postgres host. `.env.example` expects a pooled `DATABASE_URL` with `sslmode=require`. The pool allows 10 connections, idles out at 30 seconds, and fails a new connection after 20 seconds. If the machine DNS cannot resolve the Neon host, the pool falls back to public DNS and still uses the original hostname for TLS. Schema changes ship by editing `db/schema.sql` and letting the next process run it. There is no separate migrate step.

Optional services, all inert when their variables are empty: Google OAuth, Resend mail, Cloudflare R2, OpenAI, Anthropic. Gemini is the intended first model when `GEMINI_API_KEY` is set.

## Dependencies

Versions locked in `package-lock.json` on this commit.

| Package | Locked version | Role |
| --- | --- | --- |
| `next` | 16.3.8 | App framework. Build uses webpack (`next build --webpack`). |
| `react` | 19.2.8 | UI. |
| `react-dom` | 19.2.8 | UI. |
| `pg` | 8.23.1 | Postgres driver. |
| `lucide-react` | 1.51.0 | Icons. |
| `@aws-sdk/client-s3` | 3.1146.0 | R2 photo storage (S3 API). |
| `@huggingface/transformers` | 4.3.0 | On-device trainer and transcription models. |
| `@noble/hashes` | 2.4.0 | Hash helpers. |
| `@neon/config` | 1.8.4 | Neon config package. Present as a dependency. |
| `@neon/env` | 1.5.1 | Neon env package. Present as a dependency. |
| `server-only` | 0.0.1 | Keeps server modules out of the client bundle. |
| `tailwindcss` | 4.3.3 | Styling. Dev dependency. |
| `@tailwindcss/postcss` | 4.3.3 | Tailwind PostCSS plugin. Dev dependency. |
| `typescript` | 5.9.3 | Types. Dev dependency. |
| `eslint` | 9.39.5 | Lint. Dev dependency. |
| `eslint-config-next` | 16.3.8 | Next lint rules. Dev dependency. |
| `vitest` | 5.0.3 | Tests. Dev dependency. |

`package.json` also ranges `@types/node` at `^22.20.5`, `@types/pg` at `^8.23.1`, and `@types/react` / `@types/react-dom` at `^19`. The npm package name is `sreeteish`, version `0.1.0`, private.
