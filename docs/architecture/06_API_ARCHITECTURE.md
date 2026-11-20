# API architecture

Every route below is a file under `src/app/api`. The method is the exported function. Authentication means `getSessionUser()` unless noted. Mutations use `assertSameOrigin` where the route imports it. Error JSON is `{ error }` from `errorResponse` (`src/server/http.ts` lines 43–49), with status 400, 401, 403, 409, 413, 415, 429, 500, or 503.

This inventory lists the route and the rule. It does not paste every response field.

## Auth

| Method and path | File | Who can call | Database |
| --- | --- | --- | --- |
| POST `/api/auth/signup` | `auth/signup/route.ts` | Public, same origin, rate limit. Age and AI consent must be `"yes"` | Insert `users`, create session |
| POST `/api/auth/signin` | `auth/signin/route.ts` | Public, same origin, 8 attempts per 15 minutes per client and email | `users`, `sessions` |
| POST `/api/auth/signout` | `auth/signout/route.ts` | Same origin. Deletes the session if the cookie is present | `sessions` |
| GET `/api/auth/me` | `auth/me/route.ts` | Anyone. No cookie returns 401 `{ user: null }` | `sessions` join `users` |
| POST `/api/auth/password` | `auth/password/route.ts` | Signed in | `users` |
| DELETE `/api/auth/account` | `auth/account/route.ts` | Signed in | User and cascaded rows |
| POST `/api/auth/ai-consent` | `auth/ai-consent/route.ts` | Signed in | `users.ai_consent_at` |
| GET `/api/auth/google` | `auth/google/route.ts` | Public if Google env is set | Starts OAuth |
| GET `/api/auth/google/callback` | `auth/google/callback/route.ts` | OAuth redirect | `users` |
| GET `/api/auth/google/pending` | `auth/google/pending/route.ts` | Browser during Google sign-up | Short-lived state |
| POST `/api/auth/google/finish` | `auth/google/finish/route.ts` | Same origin | Creates the account |
| POST `/api/auth/recover` | `auth/recover/route.ts` | Public, rate limited | `password_resets`, email |
| POST `/api/auth/recover/arrive` | `auth/recover/arrive/route.ts` | Ticket from the mail link | `password_resets` |
| POST `/api/auth/recover/verify` | `auth/recover/verify/route.ts` | Code check | `password_resets` |
| POST `/api/auth/recover/password` | `auth/recover/password/route.ts` | After verify | `users` |

Google and recover routes do not use the session cookie as the identity. They use OAuth state or a reset ticket. **VERIFIED** from the route list and `src/server/google.ts` / `password-reset.ts` existing. Each recover branch was not re-read line by line. **PARTIALLY VERIFIED** for the reset state machine details.

## Journal and photos

| Method and path | Auth | Notes |
| --- | --- | --- |
| GET `/api/data` | Session | `user_data` for that id |
| PUT `/api/data` | Session, same origin | Optimistic `revision`. Body must look like app state |
| GET `/api/photos/[id]` | Session | Reads `users/{userId}/{id}.jpg` from R2 |

## Nutrition v1

All of these require a session except the nutrient dictionary.

| Method and path | Purpose |
| --- | --- |
| GET `/api/v1/foods/nutrients` | Public static dictionary. No database |
| GET `/api/v1/foods` | The signed-in person's foods |
| POST `/api/v1/foods` | Create a food |
| GET, PATCH, DELETE `/api/v1/foods/[id]` | One food, owner-scoped |
| GET `/api/v1/foods/search` | Search, limit clamped in the server |
| GET, POST `/api/v1/recipes` | List and create |
| GET, PATCH, DELETE `/api/v1/recipes/[id]` | One recipe |
| POST `/api/v1/recipes/calculate` | Deterministic totals |
| GET, POST `/api/v1/products` | Private products |
| GET, DELETE `/api/v1/products/[id]` | One product |
| GET `/api/v1/products/search` | This person's products |
| GET `/api/v1/products/barcode/[gtin]` | This person's barcode |
| POST `/api/v1/products/[id]/labels` | Save a confirmed label |
| POST `/api/v1/products/label-read` | Model reads a label photo, person must confirm before save |

Older helpers still exist: GET `/api/foods` (session, returns an empty catalogue from `getFoodCatalogue`), POST `/api/foods/resolve` (session, AI lookup).

## AI and board

| Method and path | Auth | External |
| --- | --- | --- |
| GET `/api/ai/chat` | Session | Reports whether a provider key exists |
| POST `/api/ai/chat` | Session, AI consent, rate limit | Streams a model |
| POST `/api/nutrition/estimate` | Session, rate limit | Meal model |
| GET `/api/v1/ai/status` | Session | Gateway status, no model call |
| GET, POST `/api/leaderboard` | Session | `board_scores` |
| POST `/api/leaderboard/report` | Session | May send mail |
| GET `/api/leaderboard/report/approve` | Not a session. A token query parameter | Approves a report |

## Problems versus risks

**Confirmed**

- Two food surfaces exist: `/api/foods` (empty catalogue) and `/api/v1/foods` (the nutrition schema). They are not duplicates of the same query.
- `GET /api/leaderboard/report/approve` is unauthenticated aside from the token in the link (`src/app/api/leaderboard/report/approve/route.ts`). That is by design for an email link. The token must stay unguessable. The route returns plain text, unlike JSON errors elsewhere.
- `GET /api/v1/foods/nutrients` is intentionally public.

**Potential, not proven by exploit**

- Rate limits on the deployed build depend on that build containing `src/server/rate-window.ts`. This repository has it. The live deployment commit was not re-checked here.
- A route that forgot `getSessionUser` would trust the client. The private routes inspected use the session. A line-by-line re-audit of every PATCH body was not repeated in this pass.

```mermaid
flowchart TD
  req[Browser fetch]
  origin{Mutation and Origin matches Host?}
  limit[Shared or in-test rate window]
  session[getSessionUser]
  rules[Route validation]
  sql[query in src/server/db.ts]
  schema[ensureSchema runs db/schema.sql once per process]
  json[JSON response]
  err[errorResponse maps HttpError or 500]

  req --> origin
  origin -->|rejected| err
  origin --> limit
  limit -->|over limit| err
  limit --> session
  session -->|missing on a private route| err
  session --> rules
  rules --> sql
  sql --> schema
  schema --> json
```
