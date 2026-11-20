# Ostin baseline report

Measured 16 November 2026 on branch `audit/baseline`, starting from commit `4b73ba0`. This file is the reference point for later improvements. Nothing in the application was fixed while it was written.

The structural map of screens, APIs, tables, and packages is in `docs/architecture/baseline-audit.md`. This report records what was run, and what failed.

## How this was measured

| Check | Command | Result |
| --- | --- | --- |
| Tests | `npm test` (Vitest 5.0.3) | Passed |
| Lint | `npm run lint` | Failed |
| Typecheck before the build | `npx tsc --noEmit` | Failed, generated files only |
| Production build | `npm run build` (`next build --webpack`) | Passed |
| Typecheck after the build | `npx tsc --noEmit` | Passed |
| HTTP timings | `curl.exe` against `https://baumb-app.vercel.app`, five samples after one warmup | Recorded below |
| AI outcomes | Read-only totals from production `ai_requests`. No account identifiers. | Recorded below |

`http://localhost:3000` did not accept a connection, so there are no local timings. A second dev server was not started. Production environment variables were not listed. Signed-in routes and live model calls were not made.

## Existing errors

### Lint: failed

`npm run lint` exited 1. ESLint reported **35 errors and 23 warnings**. The production build does not fail on these, so they ship.

Errors, by rule:

| Rule | Count | What it flags |
| --- | --- | --- |
| `react-hooks/refs` | 16 | A ref is read while rendering |
| `react-hooks/purity` | 8 | `Date.now()` or another impure call during render |
| `react-hooks/set-state-in-effect` | 7 | `setState` called directly in an effect |
| `react/no-unescaped-entities` | 2 | A raw apostrophe in JSX text |
| `react-hooks/immutability` | 1 | `finish` used before its declaration in `daily-slide.tsx` |
| React Compiler memoization skip | 1 | `split-workout.tsx` |

Files that contain at least one error: `src/components/auth/auth-form.tsx`, `src/components/daily-slide.tsx`, `src/components/exercise-library.tsx`, `src/components/home-archive.tsx`, `src/components/nutrition/meal-estimate.tsx`, `src/components/review/review-view.tsx`, `src/components/trainer.tsx`, `src/components/workout-form.tsx`, `src/components/workout/session-close.tsx`, `src/components/workout/session-logger.tsx`, `src/components/workout/split-workout.tsx`.

Warnings: 12 times `<img>` instead of `next/image`, 10 unused bindings, 1 missing effect dependency. Warning-only files include `body-figure.tsx`, `brand.tsx`, `exercise-posture.tsx`, `home-dashboard.tsx`, `motion-home.tsx`, `profile-settings.tsx`, `account-card.tsx`, `voice-log.tsx`, `src/engine/workout/context.ts`, `src/lib/health-context.ts`, `src/lib/themes.ts`, and `src/server/photos.ts`.

### Typecheck: source is clean; a stale `.next` cache is not

Before the build, `npx tsc --noEmit` exited 2 with **48 errors**. Every error was in `.next/types` and pointed at deleted modules: gallery, music, and `trainer`. No error was in `src`.

`npm run build` regenerated those types. Its own TypeScript step finished in 23.6 seconds with no error. A second `npx tsc --noEmit` then exited 0.

Baseline: application source typechecks. A leftover `.next/types` tree from removed routes fails `tsc` until the next build.

## Current test coverage

Vitest, 16 November 2026, 15:11 local time:

- **61 files, 481 tests, all passed**
- Duration 9.13 seconds
- Config: `vitest.config.mts`, environment `node`, include `src/**/*.test.ts`
- No coverage provider is installed (`@vitest/coverage-v8` is absent). There is no line or branch percentage.

File pairing, which is not line coverage: **60 of 276 source files (21.7%)** have a sibling `*.test.ts`. The other 216 do not.

| Area | Files with a sibling test |
| --- | --- |
| `calculations` | 24 / 30 |
| `engine/workout` | 6 / 10 |
| `server/nutrition` | 5 / 7 |
| `server` (other) | 4 / 16 |
| `server/ai-models` | 4 / 14 |
| `server/ai-gateway` | 3 / 7 |
| `lib` | 13 / 43 |
| `agent` | 1 / 1 |
| `app/api` | 0 / 38 |
| `app` pages | 0 / 31 |
| `components` | 0 / 73 |
| `engine/nutrition`, `engine/shared`, `data`, `services`, `src/proxy.ts` | 0 / 6 |

Untested surfaces include every page, every route handler, the shell, the journal store, auth, mail, the database pool, and password reset on the server. The tested core is the deterministic calculators and parts of the nutrition and model layers.

## Build success

**Success.** `npm run build` exited 0 in 97.1 seconds.

- Next.js 16.3.8, webpack
- Compile 25.2 seconds
- TypeScript 23.6 seconds
- 63 static pages generated in 1.5 seconds
- Routes emitted match the current app: pages from `/` through `/workouts/today`, and the API routes under `/api` and `/api/v1`. Gallery and music routes were not emitted.

The build does not lint. Lint failure and build success are both true at this baseline.

## Existing security findings

These are observations. They were not turned into fixes.

1. **Database TLS certificates are not verified.** Non-local pools in `src/server/db.ts` set `rejectUnauthorized: false`. A connection can be intercepted without the certificate check failing.
2. **The runtime role can change the schema.** The first query in each process runs all of `db/schema.sql`. There is no separate migration role and no row-level security. Ownership is enforced only by the SQL inside each route.
3. **Sign-in and sign-up limits live in one process.** `rateLimit` in `src/server/http.ts` keeps counts in memory and keys them on the first `x-forwarded-for` value. A new instance starts at zero. The limit is not shared across instances.
4. **Approving a board report is a GET that changes data.** `GET /api/leaderboard/report/approve?token=…` hides a name for everyone. The token is stored as a hash, and it also travels in the URL, so it can appear in logs, referrers, and browser history.
5. **A report hides a display name, not a person.** After the name changes, the new name is visible. `nameDiscouraged` warns and does not reject a name.
6. **Password-reset copy points at a control that is gone.** For an account with no password, `src/server/password-reset.ts` says to choose Continue with Google. That button is no longer on the sign-in form.
7. **The privacy notice names a support address the settings screen does not show.** Privacy tells people to write to "the address in the app settings". Settings shows the account email and no separate contact address.
8. **`GET /api/ai/chat` answers without a session.** The body is only `{ enabled: true|false }`. It reveals whether a provider key is configured.
9. **Account deletion removes progress photos, then the user row.** Child rows that reference `users` cascade. Gallery cleanup was removed with the gallery feature. This inspection did not check whether old gallery objects remain in storage.

What already holds: passwords are scrypt and compared in constant time; the session cookie is `httpOnly`, `SameSite=Lax`, and `Secure` in production; only the SHA-256 of the token is stored; routes take the user from `getSessionUser()`; mutations require same-origin JSON; personal AI tasks refuse the call when `aiConsent` is false (`src/server/ai-models/services/model-execution.ts`).

## API response times

Unsigned requests from this machine to `https://baumb-app.vercel.app` on 16 November 2026. Times are `time_total` from curl, so they include the network. One warmup call is listed separately. The median is the middle of the next five calls. Values are milliseconds.

| Request | Status | First call | Median of five | Fastest | Slowest |
| --- | --- | --- | --- | --- | --- |
| `GET /privacy` | 200 | 1104 | 108 | 99 | 230 |
| `GET /signin` | 200 | 560 | 115 | 99 | 398 |
| `GET /dashboard` | 307 to sign-in | 987 | 136 | 122 | 304 |
| `GET /api/v1/foods/nutrients` | 200 | 581 | 128 | 90 | 867 |
| `GET /api/auth/me` | 401 | 1261 | 343 | 320 | 573 |
| `GET /api/foods` | 401 | 2338 | 358 | 320 | 892 |
| `GET /api/ai/chat` | 200 | 319 | 399 | 328 | 1635 |

Reading: public pages settle near 100–140 ms after the first hit. Unauthenticated API calls that touch the session or the database settle near 340–400 ms, with a first call as slow as 2.3 seconds. The nutrient dictionary, which does not check a session, is usually near 130 ms and once took 867 ms.

Not measured: any signed-in call, food search, recipe calculation, journal save, photo read, or a live meal estimate. Those need a session, and this run did not create one.

### Recorded model-call durations

From production `ai_requests` at the time of this report. `latency_ms` is the server's own timer, not the curl time above. Failed rows have no provider or model stored.

| Task | Outcome | Calls | Average | Latest |
| --- | --- | --- | --- | --- |
| `meal_estimate` | ok, `gemini` / `gemini-3.5-flash-lite` | 5 | 4,115 ms | 2026-11-16 04:22 UTC |
| `meal_estimate` | failed, `timeout` | 5 | 45,007 ms | 2026-11-12 13:03 UTC |
| `meal_estimate` | failed, `http_502` | 1 | 37,770 ms | 2026-11-12 13:02 UTC |
| `food_lookup` | failed, `timeout` | 3 | 45,005 ms | 2026-11-12 09:08 UTC |

Meal estimate: **5 of 11 recorded calls succeeded (45%).** The five successes are the recent ones, on `gemini-3.5-flash-lite`, and they average about 4.1 seconds. The six failures are older and sit on the 45 second timeout, plus one HTTP 502.

Food lookup: **0 of 3 recorded calls succeeded.** Each hit the 45 second timeout. There is no successful food-lookup row.

`trainer_chat` and `workout_explanation` have no rows.

## Known functional problems

1. **Food lookup has no recorded success.** Three attempts, three timeouts. A phrase the food tables do not contain does not yet have a proven path through the model.
2. **Meal estimate is mixed.** Recent calls on `gemini-3.5-flash-lite` succeeded in about 4 seconds. The earlier failures took the full 45 second timeout or returned HTTP 502. The code default, when `GEMINI_MODEL` is unset, is still `gemini-3.8-flash` (`src/server/gemini.ts`). The successful rows show the name `gemini-3.5-flash-lite`; this report did not read the environment to see how that name was chosen.
3. **Password reset and board-report mail stop when Resend is not configured.** `sendMail` throws 503, "Password recovery email isn't available right now.", when `RESEND_API_KEY` or `EMAIL_FROM` is empty. The board report checks mail before it inserts a row. This run did not list production variables, so it does not confirm whether those two are set today.
4. **A Google-only account is told to use a button that is not on the page.** The reset message still says "choose Continue with Google."
5. **There is no support address on Settings**, while the privacy notice sends people there.
6. **`Trainer` links to `/trainer`, and that page does not exist.** The trainer and voice screens are not mounted by the current shell, so a person on Home cannot reach that link. The link is still in the component.
7. **The AI gateway is not attached to a route.** `handleGatewayRequest` exists. The public AI routes call the model layer directly. `workout_explanation` has no caller in the recorded traffic.
8. **This is a website.** There is no iOS or Android binary in the repository. Store submission is outside this build.

## Existing technical debt

1. **No migration history.** Schema changes are edits to `db/schema.sql`, applied with `CREATE … IF NOT EXISTS` on the next process start. Removing a `CREATE TABLE` does not drop an old table. Gallery, follows, and music are no longer created. Whether those tables remain in Neon was not checked.
2. **Two food stores.** `public.foods` and `public.food_keys` remain beside `nutrition.foods`. New nutrition work uses the `nutrition` schema.
3. **The whole journal is one JSON document** in `user_data.state_json`, with an integer revision. Workouts, meals, and plans are not relational rows. The server stores the document and does not recompute the plan.
4. **Dead UI is still in the tree.** `HomeArchive`, `MotionHome`, `AppDock`, and `VoiceLog` are not mounted. `HomeArchive` is also one of the lint-error files.
5. **Docs lag the code.** `docs/architecture/current-system-audit.md` is dated 5 November 2026 and still describes gallery, music, and a shared AI food catalogue. `docs/ostin-backend-and-ui-report.md` still describes music and gallery.
6. **Tests stop at pure functions.** Routes, pages, components, auth, mail, and the database pool have no tests. Line coverage is not collected.
7. **Lint is not a build gate.** 35 hook and purity errors coexist with a green production build.
8. **Limits that matter for abuse are split.** Project AI ceilings are in `ai_requests` and are shared. Sign-in limits and the AI concurrency semaphore are per process.
9. **TypeScript target is ES2017.** New code cannot use `String.replaceAll` or bigint literals without failing that target.
10. **Neon Auth packages are dependencies** (`@neon/config` 1.8.4, `@neon/env` 1.5.1). Sign-in is the app's own scrypt session, not Neon Auth.
11. **The working tree is dirty with line-ending-only diffs** in files that `git diff --ignore-cr-at-eol` treats as unchanged. They are not part of commit `4b73ba0` and were not staged for this report.

## Baseline numbers to beat

Use these as the before-state. A later change should say which row moved.

| Measure | Baseline on 16 November 2026 |
| --- | --- |
| Vitest | 481 / 481 passed, 61 files, 9.13 s |
| Source files with a sibling test | 60 / 276 (21.7%) |
| API routes with a sibling test | 0 / 38 |
| Components with a sibling test | 0 / 73 |
| ESLint | 35 errors, 23 warnings, exit 1 |
| `npm run build` | exit 0, 97.1 s |
| `tsc` on a fresh `.next` | exit 0 |
| `tsc` on a stale `.next` after route deletions | 48 errors, all under `.next/types` |
| Unsigned `GET /api/auth/me` | median 343 ms, status 401 |
| Unsigned `GET /api/v1/foods/nutrients` | median 128 ms, status 200 |
| Unsigned `GET /api/ai/chat` | median 399 ms, status 200 |
| Meal estimate, recorded | 5 ok / 11 calls; ok average 4,115 ms on `gemini-3.5-flash-lite` |
| Food lookup, recorded | 0 ok / 3 calls; timeout average 45,005 ms |
