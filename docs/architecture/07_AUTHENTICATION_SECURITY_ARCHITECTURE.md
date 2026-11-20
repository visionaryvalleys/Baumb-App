# Authentication and security

## What a session is

Ostin does not use JWT access tokens or refresh tokens. **NOT FOUND.**

A session is a random 32-byte token (`src/server/auth.ts` line 40). The browser stores it in the cookie `baumb_session`. The database stores only `sha256(token)` in `sessions.token_hash`. The cookie is `httpOnly` (JavaScript on the page cannot read it), `sameSite: "lax"`, path `/`, 30 days, and `secure` when `NODE_ENV` is production (lines 7–8 and 46–54).

Passwords are hashed with scrypt, N=16384, r=8, p=1 (lines 8 and 23–26). Comparison uses `timingSafeEqual` (line 34).

There is no role table. **NOT FOUND.** Authorization is "this session's user id" versus "someone else's id". SQL adds `owner_user_id = $session` or `user_id = $session`.

## Flow

```mermaid
flowchart TD
  start[Open a page under the app]
  proxy{Cookie baumb_session present?}
  signin[Redirect to /signin]
  page[Show the page]
  api[API call]
  lookup{SHA-256 of cookie matches sessions and is unexpired?}
  work[Run the route with that user id]
  deny[401 Please sign in]

  start --> proxy
  proxy -->|no| signin
  proxy -->|yes, optimistic| page
  page --> api
  api --> lookup
  lookup -->|yes| work
  lookup -->|no| deny
```

`src/proxy.ts` only checks that the cookie exists. It does not check the database. The API does.

### Register

`POST /api/auth/signup` requires a real name, email, password, matching confirmation, `ageConfirmed: "yes"`, and `aiConsent: "yes"` (route lines 15–18). It inserts `users` with `ai_consent_at = now()` and starts a session.

### Log in

`POST /api/auth/signin` rate-limits, loads the user by email, and verifies the password. Unknown emails still run a hash so timing is less revealing (route lines 21–23). Success calls `createSession`.

### Authenticated request

`getSessionUser` joins `sessions` to `users` where the hash matches and `expires_at > now()` (`auth.ts` lines 63–71). The route uses `user.id` in SQL.

### Unauthorized request

No cookie or an expired hash: 401. A mutation from another site: 403 from `assertBrowserOrigin` (`http.ts` lines 16–25). A non-JSON mutation: 415.

### Expiry

After 30 days the SQL condition fails. The proxy may still show a page if the cookie sits in the browser, then the API returns 401. There is no sliding refresh token.

### Log out

`POST /api/auth/signout` deletes the session row and the cookie (`destroySession`, `auth.ts` lines 74–80).

## Other controls

| Control | Evidence | Limit |
| --- | --- | --- |
| Same-origin mutations | `src/server/http.ts` | Browsers. A non-browser client can omit Origin and `assertBrowserOrigin` returns early (lines 17–18) |
| Rate limits | `rateLimit` and `limitPerUser` | Shared Postgres table outside tests (`rate-window.ts` lines 35–37). Tests stay in memory |
| Input size | `readJson` | 413 when the body is too large |
| CORS allow-list | — | **NOT FOUND** as an `Access-Control-Allow-Origin` config in `next.config.ts` |
| RLS | `db/schema.sql` | **NOT FOUND** |
| Secrets in git | — | Values were not printed. Variables are read from `process.env` |
| TLS to Postgres | `db.ts` line 87 | Encryption is on for non-local hosts; certificate verification is off |
| Error text | `src/server/monitor.ts` | Unexpected errors can go to Sentry only if `SENTRY_DSN` is set, and meal, password, and database URL text is dropped or redacted |

Password reset mail is sent only when Resend is configured (`src/server/mail.ts`). The reset row stores hashes (`db/schema.sql` lines 96–108).

Google sign-in is a separate path in `src/server/google.ts`. It is off unless both Google client variables are set.
