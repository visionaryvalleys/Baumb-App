# Ostin regression test report

Recorded 16 November 2026 on branch `audit/stage-2-remediation`. Commands were run in this working tree after the remediation edits. Nothing was written to the production Neon branch. The dev server was not started.

Stage 0 baseline: Vitest 481/481 in 61 files. This pass: **486/486 in 62 files**.

## Commands

| Command | Result |
| --- | --- |
| `npm test` (`vitest run` 5.0.3) | Passed. 62 files, 486 tests. First run after Next.js 16.4.1 and Vite 8.3.3: 6.62s. Run after Zod 4.6.6: 7.65s. |
| `npm run build` | Passed twice. Next.js 16.4.1 (webpack). First build: compile 15.0s, TypeScript 18.2s, 63 static pages. Second build, after the Zod override: compile 8.4s, TypeScript 6.9s, 63 pages. |
| `npm run lint` | Same as Stage 1: 35 errors, 23 warnings, counted from JSON across 343 files. Those hook findings were left in place. See the remediation report. |

The five new tests are in `src/server/access-boundary.test.ts`. The other 481 are the existing suite, including nutrition, recipe, workout, session-day, and auth-validation.

## Critical-fix checks

### Login still works after authentication changes

Authentication code was not changed. The cookie name, scrypt parameters, and session query are the same.

`src/lib/auth-validation.test.ts` passed inside the suite:

- `Alex@Example.COM` normalizes to `alex@example.com`. A missing domain is rejected.
- `short1` and `longenough` are rejected. `longenough1` is accepted.
- A blank confirmation and a mismatched confirmation are rejected. A matching confirmation is accepted.
- `https://evil.example` and `//evil.example` are sent back to `/dashboard`. `/nutrition` is kept.
- A blank name is rejected.

A live sign-in was not submitted. This machine's database URL points at production, and no throwaway account was created.

### Users cannot access another user's meals

`src/server/access-boundary.test.ts` passed. It reads the route and query source and fails if a later edit drops the session scope:

- `/api/data` calls `getSessionUser`, filters with `WHERE user_id = $1`, and does not read `body.userId` or `body.user_id`. Workout history and logged meals are inside that document.
- Foods, recipes, and products include `owner_user_id = $1` (products use `$1::uuid`). A null owner remains the shared reference catalogue.
- The photo route calls `readPhoto(user.id, id)`, and the object key is `users/${userId}/${photoId}.jpg`.
- All 38 `src/app/api/**/route.ts` files either call `getSessionUser` or are on the public list (sign-up, sign-in, sign-out, Google, password recovery, the leaderboard approval link, and the static nutrient list).

No forged request was sent to a running server.

### Workout sessions save correctly

`src/calculations/workout.test.ts` and `src/calculations/session-day.test.ts` passed inside the suite. They cover plan generation, session duration, progressive load, and the session day. The save path in `/api/data` still writes `user_data` for the session user and still rejects a body that is neither a journal envelope nor application state.

No workout was saved to the database.

### Nutrition calculations return expected results

These assertions passed inside the suite.

From `src/calculations/nutrition.test.ts`:

- 150 g of the chicken fixture is 248 kcal and 46.5 g protein.
- 50 g of the oats fixture is 5 g fibre.
- Two meals on 2026-05-01 total 200 kcal. An empty day has null totals.
- 0.1 g protein plus 0.2 g protein is 0.3 g.
- 1500 kcal against a 2000 kcal target leaves 500 kcal. 120 g protein against 160 g is 75%.

From `src/calculations/recipe-math.test.ts`:

- The sample recipe totals `energy_kcal` 481.8, protein 23.92 g, carbohydrate 71.4 g, fat 10.86 g, fibre 11.72 g.
- Four servings are 120.45 kcal each. A 180 g weighed serving is 144.54 kcal.
- Raising the cooked weight from 600 g to 900 g changes the per-100 g energy from 80.3 kcal to 53.533333333 kcal and leaves the total calories unchanged.

Oil calories were not invented. The existing null-oil cases were not edited.

### Invalid API requests are rejected

Auth validation, above, rejects a bad email, a weak password, and an off-site next path. The journal route still answers 400 with "That isn't valid Ostin data." when the body fails both the envelope check and the state check. That HTTP call was not made against a server. The validation functions that can run without a database did run, and they passed.

### Expired tokens cannot access protected endpoints

`getSessionUser` still selects a session only when `s.expires_at > now()`, and the cookie options still set `httpOnly: true`. `access-boundary.test.ts` fails if either string disappears.

An expired cookie was not presented to a server. Proving the SQL predicate against a real row would mean writing a session into production, which this pass does not do.

## What the suite does not cover

There are still no browser tests and no API tests that open a database pool. Line coverage was not collected. The React hook lint findings were not clicked through, because those components were not edited.

The production site was not redeployed. The local webpack build is the deployment check that was run.
