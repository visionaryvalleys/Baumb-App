# Security notes and technical debt

This is an inventory from this read. It does not replace the earlier scanner reports. Nothing here was changed.

## Findings

| Rank | Item | Evidence | Practical effect |
| --- | --- | --- | --- |
| HIGH | Postgres TLS certificate is not verified for non-local hosts | `src/server/db.ts` line 87 `rejectUnauthorized: false` | A network attacker who can intercept the database connection is not rejected for a bad certificate. Traffic is still encrypted |
| MEDIUM | The page gate only checks that a cookie exists | `src/proxy.ts` lines 6–9 | An expired cookie still opens the page shell. The API then returns 401. Data is not returned |
| MEDIUM | Same-origin check allows a missing `Origin` | `src/server/http.ts` lines 17–18 | A non-browser client can call mutations if it has the cookie. Browsers on other sites cannot |
| MEDIUM | Board approval is a GET with a token | `src/app/api/leaderboard/report/approve/route.ts` | Anyone with the link can approve. That is the design of an email link. A leaked link is the risk |
| MEDIUM | Legacy `foods` tables remain in the schema while the catalogue function returns `[]` | `db/schema.sql` lines 37–58, `src/server/foods.ts` lines 42–45 | Two food models. New work uses `nutrition.*`. Old tables can confuse operators |
| LOW | `AppDock`, `VoiceLog`, and the local Hugging Face models are not mounted from a page | import search | Dead weight and a dependency that production pages do not call |
| LOW | `zod` is overridden in `package.json` and was not found as the API validator | `package.json` | The override does not document the real validators, which are hand-written |
| LOW | No CI workflow in the repo | `.github` search | Tests run only when someone runs them |
| INFO | No row-level security | `db/schema.sql` | Safety depends on every route using the session id. Routes inspected do |
| INFO | No JWT | `src/server/auth.ts` | Session theft means stealing the cookie. `httpOnly` reduces script theft |

## Confirmed strengths

- Session token is random and only the hash is stored.
- Password check is scrypt plus a constant-time compare.
- Journal and nutrition writes take the user id from the session.
- AI metadata does not include the prompt.
- Unexpected errors strip emails, database URLs, cookies, and password assignments before Sentry (`src/server/monitor.ts`).

## Debt that is structural

- One document for the whole journal couples every feature to one row.
- Schema is applied by the app, so a bad edit to `db/schema.sql` runs in production on the next cold start. There is no separate migration review step in the repo.
- Older audit `docs/architecture/current-system-audit.md` describes in-memory limits and gallery/music servers. The code has moved. Treat that file as historical.
