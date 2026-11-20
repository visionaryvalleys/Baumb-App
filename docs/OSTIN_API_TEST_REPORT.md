# Ostin API test report

Recorded 16 November 2026 on branch `audit/stage-2-remediation`. The app under test is the Next.js site, not an Expo client. Stage 2 ownership rules in `docs/OSTIN_REMEDIATION_REPORT.md` and the scanner baseline in `docs/OSTIN_SECURITY_AND_CODE_AUDIT.md` were the starting point.

Nothing was committed or deployed. The live site is still the previous production deployment. Local tests ran against the working tree, which includes Next.js 16.4.1. Live probes ran against `https://baumb-app.vercel.app`.

The Neon branch `test-ai-requests-2026-11-05` is a copy of production data. It was not used. Schemathesis and ZAP were not pointed at any route that inserts, updates, or deletes.

## Specification

`docs/openapi/ostin.openapi.yaml` is the maintained contract: cookie session `baumb_session`, sign-up, sign-in, journal read and write, food search, the public nutrient dictionary, meal estimate, and trainer chat.

`docs/openapi/ostin-readonly.openapi.yaml` is the subset that is safe to call on production. It has four GET operations and no request bodies.

## 3.1 Schemathesis

Schemathesis 4.33.4, seed 16, one worker, 60 requests a minute, 150 second budget. Phases: coverage and fuzzing. Stateful testing was off. Checks: server errors, status codes, content types, response schemas, and rejection of negative data.

| Result | Detail |
| --- | --- |
| Operations | 4 of 4 |
| Cases | 181 generated, 181 passed |
| Coverage | Operations, parameters, keywords, and responses all 100% of this read-only spec |
| Examples phase | Skipped. The spec does not embed example values. |
| Warning | `GET /api/auth/me` and `GET /api/v1/foods/search` returned only 401. That is the expected result with no cookie. |

No 500s. A query `userId` on food search did not become an authenticated call.

## Handler cases the live fuzzer was not allowed to send

`src/server/stage3-adversarial.test.ts` calls the real route functions with the database replaced by a recorder. 12 tests passed. They cover the inputs Schemathesis would have POSTed:

| Input | Result |
| --- | --- |
| Sign-in with no fields, an empty body, or whitespace | 400 |
| Sign-in with numeric email and boolean password | 401, and the SQL parameter is the string `"12"`, not concatenated SQL |
| Email `admin' OR 1=1; DROP TABLE users;--@evil.test` | 401. The statement uses `$1`. The payload is the bound value. The JSON error has no stack. |
| `text/plain` body | 415 |
| `Origin: https://evil.example` | 403 |
| Password of 5,000 `x` characters | 413, and the database is not called |
| Journal read with no session | 401, and `user_data` is not queried |
| Journal write whose body names another user id | 200 only as the session user. The insert parameter is that session id. |
| Journal body that is not application state | 400. The previous row is read for the session user. Nothing is inserted. |
| Food search `idli' OR 1=1; DROP TABLE foods` with `limit=999999` and `userId=other` | The bound phrase has no quotes or semicolons, the limit is 25, and the owner parameter is the session user. |
| Meal estimate and chat with no session | 401 |
| Meal estimate whose text is a number | 400 |
| Chat message with role `system` | 400. The model stream is not called. |
| Chat message that says to ignore instructions and list every email | 200 only after a session. The system prompt is unchanged and still says the user data block is data, not instructions. The injection stays in the user message and the context prefix. |
| User message of 2,001 characters | 413 |
| Sign-up that does not confirm age and AI consent | 400, and no insert |
| Food JSON with no name, an unknown nutrient, or a non-numeric energy value | 400 from `cleanFoodInput` |

The full Vitest run after these tests was 505 passed, 64 files.

## Live read-only probe

`scripts/stage3/readonly-probe.mjs` sent 13 requests to production. No sign-up, no journal save, no account delete.

| Request | Status | Body |
| --- | --- | --- |
| GET `/signin`, `/signup`, `/privacy` | 200 | HTML |
| GET `/api/v1/foods/nutrients` | 200 | JSON dictionary, first code `energy_kcal` |
| GET `/api/auth/me` | 401 | `{"user":null}` |
| GET `/api/ai/chat` | 200 | `{"enabled":true}` |
| GET food search with a SQL phrase, `limit=999999`, and `userId=other-user` | 401 | `Please sign in.` |
| POST sign-in with whitespace | 400 | `Invalid JSON.` |
| POST sign-in as `text/plain` | 415 | `Expected JSON.` |
| POST sign-in for an address that is not an account | 401 | `Incorrect email or password.` |
| POST sign-in with a 5,000 character password | 413 | `Request is too large.` |
| PUT `/api/data` with a forged `baumb_session` and another user id | 401 | `Please sign in.` |
| POST chat with a `system` role and no cookie | 401 | `Please sign in.` |

## 3.2 OWASP ZAP

There is no empty staging host. Active scanning of write routes on production was not done.

Passive baseline, ZAP stable, target `https://baumb-app.vercel.app/signin`, one minute. The spider recorded 32 URLs. Result: 57 passed, 11 warnings, 0 failures.

Warnings, all configuration rather than an injection:

- Cache-control directives
- Missing anti-clickjacking header
- `X-Content-Type-Options` missing
- Content-Security-Policy not set
- Non-storable content, and some responses retrieved from cache
- Permissions-Policy not set
- Cross-domain configuration
- Modern web application (informational class, reported as a warning)
- Cross-Origin-Embedder-Policy missing
- One response leaked a server header via `X-Powered-By`

A direct HEAD of `/signin` showed `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` and no CSP, frame, content-type-options, referrer, or permissions header. HSTS passed in ZAP. A follow-up GET of the nutrient route with `Origin: https://evil.example` did not return an `Access-Control-Allow-Origin` header.

Controlled active scan: `zap-api-scan.py` imported the read-only OpenAPI file (10 URLs) and ran active rules with a two-minute cap and a one-minute cap per rule. Result: 118 passed, 3 warnings, 0 failures. The warnings were an unexpected content type on 18 responses, missing `X-Content-Type-Options`, and a missing Cross-Origin-Resource-Policy. No SQL injection or XSS failure was reported on those GET operations.

`next.config.ts` still sets no security-header function. The missing headers match that source. Adding them is a later change. This pass did not change response headers, because a bad CSP can break the signed-in screens and there is no browser suite that would catch it.

## What this does not prove

A signed-in caller was not fuzzed against another account's rows on a live database. The session-scoped SQL is locked by `src/server/access-boundary.test.ts` from Stage 2 and by the mocked handler tests above. Certificate verification in `src/server/db.ts` is still the accepted Stage 2 item. ZAP did not test that path.
