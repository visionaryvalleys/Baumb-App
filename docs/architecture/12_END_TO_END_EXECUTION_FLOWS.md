# End-to-end flows

Each flow was traced through the files named. Screen components that only render a result are **PARTIALLY VERIFIED** where the API and the session module were the parts read in full.

## 1. Sign in and land in the app

```mermaid
sequenceDiagram
  participant Person
  participant SignIn as /signin
  participant API as POST /api/auth/signin
  participant DB as users and sessions
  participant Home as App shell
  participant Journal as PUT /api/data

  Person->>SignIn: email and password
  SignIn->>API: JSON, same origin
  API->>DB: find user, check scrypt hash
  API->>DB: store SHA-256 of a new session token
  API-->>SignIn: Set-Cookie baumb_session
  SignIn->>Home: signed in
  Home->>Journal: encrypted journal after edits
  Journal->>DB: user_data for that user id only
```

Starting point: `src/app/(auth)/signin/page.tsx` and `src/components/auth/auth-form.tsx`.

Final state: `AppShell` shows the signed-in app (`src/components/app-shell.tsx`). `ensureSession` loads `/api/auth/me` and then the journal.

## 2. Log a workout day

1. A page under `src/app/(app)/workouts` edits the in-memory journal (`src/lib/store.ts`).
2. Numbers such as sets and readiness are computed in `src/calculations` and `src/engine` in the browser.
3. `src/lib/session.ts` waits 800 ms and `PUT /api/data`.
4. The route checks the session and `looksLikeState` (`data/route.ts` lines 34–38).
5. SQL updates `user_data` for that user and increments `revision`.
6. The shell marks sync saved.

No model call is required to save a workout.

## 3. Log a meal from known foods

1. The nutrition page searches with `GET /api/v1/foods/search`.
2. SQL uses the session id and the `VISIBLE` predicate (`foods.ts` line 53).
3. The browser multiplies per-100 g facts by grams in `src/calculations`.
4. The meal is part of the journal document and is saved by the same `PUT /api/data` path.

## 4. Estimate a meal from text or a photo

1. `src/components/nutrition/meal-estimate.tsx` posts to `/api/nutrition/estimate`.
2. The route requires a session and a rate limit.
3. `src/server/meal-estimate.ts` asks the `meal_estimate` task.
4. The answer must match the JSON schema. Energy is checked against the calculator, not trusted blindly (see tests under `src/server` and `src/calculations`).
5. The screen shows the estimate. It becomes part of the journal only after the app saves state.

## 5. Open the app with no cookie

`src/proxy.ts` redirects to `/signin?next=...` before the page renders. If a request still hits a private API, `getSessionUser` returns null and the route answers 401.

## 6. Sign out

Settings calls `signOut` (`src/components/settings/account-card.tsx`). `POST /api/auth/signout` deletes the session row and the cookie. Local journal state is cleared by the session module (`clearLocalState` is imported in `src/lib/session.ts`).
