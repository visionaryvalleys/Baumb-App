# How the screen talks to the server

## The rule

The browser does not get a secret API key. It calls the same website it loaded, and the cookie goes with the request because it is same-origin. Mutations that change data also check that the `Origin` header matches the `Host` header (`assertSameOrigin` in `src/server/http.ts` lines 27–31).

There is no axios client, no request interceptor file, and no refresh-token header. **NOT FOUND.**

## Where calls are made

| Browser module | Calls | Role |
| --- | --- | --- |
| `src/lib/session.ts` | `/api/data`, plus sign-in helpers used by the auth form | Account and journal |
| `src/components/auth/auth-form.tsx` | sign-in, sign-up, Google pending | Account creation |
| `src/lib/board-client.ts` | `/api/leaderboard`, `/api/leaderboard/report` | Shared board |
| `src/lib/food-api.ts`, `src/lib/recipe-api.ts`, `src/lib/product-api.ts` | `/api/v1/...` | Nutrition records |
| `src/components/nutrition/meal-estimate.tsx` | `POST /api/nutrition/estimate` | Meal photo or text |
| `src/lib/trainer-chat.ts` | `GET` and `POST /api/ai/chat` | Trainer. The component `trainer.tsx` is not mounted from a page found in this pass |
| `src/components/settings/account-card.tsx` | `DELETE /api/auth/account` | Delete account |
| `src/components/auth/forgot-form.tsx` | `POST /api/auth/recover` | Reset mail |

`src/lib/session.ts` retries a failed journal save after 5 seconds (`RETRY_MS` line 36) and waits 800 ms before saving (`SAVE_DELAY_MS` line 35). That is the retry mechanism that was found.

Caching: some JSON responses set `Cache-Control`. Example: the nutrient dictionary is `public, max-age=86400` (`src/app/api/v1/foods/nutrients/route.ts`). The board and AI status use `no-store` or private caching. The browser also keeps the journal in `localStorage` under `baumb:v2` (`src/lib/store.ts` line 34).

## Representative actions

### Sign in

1. The person types email and password on `/signin` (`src/components/auth/auth-form.tsx`).
2. `signIn` in `src/lib/session.ts` posts JSON.
3. `POST /api/auth/signin` (`src/app/api/auth/signin/route.ts`) checks origin, size, and a rate limit, then looks up `users` and checks the scrypt hash.
4. A session row is inserted and the cookie is set (`src/server/auth.ts` `startSession`).
5. The form moves into the app shell. Wrong password returns 401 `Incorrect email or password.` The database is accessed. No AI call.

### Save the journal

1. Edits land in browser state (`src/lib/store.ts`).
2. After the delay, `src/lib/session.ts` puts the document to `/api/data`.
3. `PUT` in `src/app/api/data/route.ts` requires a session, checks the body shape (`schemaVersion === 2`, profile, workouts, weights), and writes `user_data` for `user.id` only.
4. The response includes the new revision. The screen's sync status becomes saved, offline, or error (`SyncStatus` in `src/lib/session.ts`).

The journal can be encrypted in the browser before it is sent (`src/lib/journal-crypto.ts`, Argon2id). The server stores the document it is given. It does not hold the journal password.

### Search food

1. The nutrition screen calls the v1 food API.
2. `GET /api/v1/foods/search` requires a session and limits how often one person can search.
3. `src/server/nutrition/foods.ts` runs SQL that shows shared active foods plus that person's own foods (`VISIBLE` around line 53).
4. Rows come back as JSON. The list on screen updates. The model is not required for a normal search.

```mermaid
sequenceDiagram
  participant Browser
  participant Page as React page
  participant Session as src/lib/session.ts
  participant API as Next.js route
  participant DB as Postgres

  Browser->>Page: tap or type
  Page->>Session: read or change local state
  Session->>API: fetch /api/... with cookie
  API->>API: same-origin check and rate limit
  API->>DB: SQL with the session user id
  DB-->>API: rows
  API-->>Session: JSON
  Session-->>Page: update the screen
```
