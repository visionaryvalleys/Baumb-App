# Gaps, recommendations, and the assessment

## Current architecture

Ostin is one Next.js 16 application. Pages and API routes deploy together. Postgres holds accounts, sessions, one journal document per person, nutrition rows, board scores, and AI metadata. Optional calls go to Gemini, OpenAI, or Anthropic, to Cloudflare R2, to Resend, and to Sentry. The Android app is a WebView around the website.

That is a **modular monolith on serverless hosting**, not microservices.

## Answers

1. **What is the architecture?** One program, split into `src/app`, `src/server`, `src/calculations`, and `src/engine`, with Postgres behind `src/server/db.ts`.

2. **Major backend parts?** Auth, journal API, nutrition SQL, recipe math, product labels, board, AI router, mail, photos.

3. **How does the frontend talk to the backend?** `fetch("/api/...")` on the same origin, with the `baumb_session` cookie. No separate API client.

4. **Where is data stored?** Neon Postgres via `DATABASE_URL`. Photos in R2 when configured. A copy of the journal in the browser under `baumb:v2`.

5. **How is authentication enforced?** The proxy checks that a cookie exists. Every private API calls `getSessionUser()`, which requires a matching unexpired hash in `sessions`.

6. **Internal versus external?** Internal: pages, routes, calculators, database. External when configured: model providers, R2, Resend, Google OAuth, Sentry, an alert webhook.

7. **How does AI work?** A task policy picks JSON or a stream, a router picks a provider, the answer is checked, and only metadata is stored in `ai_requests`. Calculators stay in charge of numbers.

8. **A major action.** Sign-in writes a session. Later edits wait 800 ms, then `PUT /api/data` writes `user_data` for that user id and returns the new revision.

9. **Critical pieces.** `DATABASE_URL` and Postgres, `src/server/auth.ts`, `src/app/api/data/route.ts`, and `src/lib/session.ts`. Without them the app cannot sign in or keep a journal. AI, mail, and photos can be absent and the rest still runs.

10. **Biggest weaknesses.** Database TLS does not verify the server certificate (`db.ts` line 87). One JSON document per person will get heavy. Each serverless instance opens its own pool of 10. There is no CI in the repo. The schema is applied by the running app.

11. **What is missing?** Versioned migrations, row-level security, a staging database setting, a job runner, and mounted UI for the on-device models. A dedicated empty staging environment was not found in config.

12. **Before scaling.** Measure connection use against the Neon plan, keep the journal from holding photo bytes, and deploy the shared rate-limit code if the live build is older than `src/server/rate-window.ts`. Do not raise traffic on the assumption that the free database plan matches a large user count.

13. **What should stay.** Session hashes instead of JWTs. Session user id in SQL, not a user id from the browser. Deterministic calculators. AI metadata without prompt text. Same-origin cookies.

14. **Future architecture, only if the current one hurts.** Keep the monolith until a measurement says a piece must move. The first split worth considering is the journal document into tables, and a pooler in front of Postgres. Microservices would add network hops this codebase does not need.

## Current versus recommended

| | Current | Recommended next, not a rewrite |
| --- | --- | --- |
| Shape | One Next.js app | Same |
| Identity | Cookie session | Same |
| Data | One journal JSON plus nutrition tables | Same until document size is measured |
| Limits | Postgres windows in this tree | Confirm the deployed build includes them |
| AI | Explain and estimate only | Same |
| Ops | Errors optional to Sentry | Set a DSN and a webhook when paging is required |
| Schema | Applied on first query | Review `schema.sql` before production cold starts |

## Gaps found while reading

- `docs/architecture/current-system-audit.md` is stale on limits, gallery, music, and AI usage storage.
- `GET /api/foods` does not read the nutrition tables.
- Legacy `foods` and `food_keys` are still created.
- `VoiceLog` and `AppDock` are unmounted.
- `zod` is pinned and not used as the request validator in the routes that were read.
- Live deployment commit: **UNKNOWN** in this pass.
