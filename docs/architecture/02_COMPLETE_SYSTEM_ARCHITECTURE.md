# Complete system architecture

Status labels: **VERIFIED**, **PARTIALLY VERIFIED**, **NOT FOUND**, **UNKNOWN**.

## The one-sentence version

A person's phone talks HTTPS to one Next.js app. That app checks a cookie, runs TypeScript, and reads or writes Neon Postgres. A few jobs leave the app: AI model calls, photo files, and email.

```mermaid
flowchart LR
  user[Person]
  phone[Phone browser or Android WebView]
  vercel[Vercel runs the Next.js app]
  pages[Pages in src/app]
  api[API routes in src/app/api]
  auth[Session check in src/server/auth.ts]
  logic[Calculations and engines]
  db[(Neon Postgres)]
  r2[Cloudflare R2 photos]
  ai[Gemini OpenAI or Anthropic]
  mail[Resend email]
  sentry[Sentry when a DSN is set]

  user --> phone
  phone -->|HTTPS same origin cookie| vercel
  vercel --> pages
  vercel --> api
  pages -->|fetch /api| api
  api --> auth
  auth -->|SQL token hash| db
  api --> logic
  logic --> db
  api -->|journal and foods| db
  api -->|progress photos| r2
  api -->|model calls| ai
  api -->|password reset and board review| mail
  api -->|unexpected errors| sentry
```

Source file: `docs/architecture/diagrams/01-system.mmd`.

## Layer by layer

### 1. Client

**VERIFIED.** The client is the browser. There is also a Capacitor Android shell (`mobile/capacitor.config.json`) whose `server.url` is `https://baumb-app.vercel.app`. The shell is a window. The website is still the application.

### 2. Frontend

**VERIFIED.** React pages in `src/app`. Signed-in pages use `src/app/(app)/layout.tsx`, which renders `AppShell`. Public pages include `/signin`, `/signup`, `/forgot`, `/reset`, `/privacy`, `/terms`, and `/disclaimer`. The gate is `src/proxy.ts`: if the cookie is missing, those app paths redirect to `/signin`.

### 3. API layer

**VERIFIED.** Route handlers are files named `route.ts` under `src/app/api`. The browser calls them with `fetch("/api/...")`. There is no separate API host and no generated client SDK in `package.json`.

### 4. Backend services

**VERIFIED.** They are TypeScript modules in `src/server`, imported by the route files. They are not separate deployable services.

### 5. Business logic

**VERIFIED.** Two places:

- `src/calculations` — numbers the browser and the server can both run (meals, recipes, nutrition math).
- `src/engine` — workout and nutrition decisions. Comments in `src/server/ai-models/tasks.ts` lines 6–8 say calculations are never model tasks.

### 6. Authentication

**VERIFIED.** `src/server/auth.ts`. Passwords use scrypt. Sessions are random tokens; only the SHA-256 hash is stored. The cookie is `httpOnly`, `sameSite: "lax"`, and `secure` in production (lines 39–55 and 63–71).

### 7. Database

**VERIFIED.** Postgres through the `pg` package. Pool settings are in `src/server/db.ts` lines 82–88: at most 10 connections, 30 second idle timeout, 20 second connect timeout. Non-local connections set `rejectUnauthorized: false`.

### 8. File storage

**VERIFIED, conditional.** `src/server/photos.ts` uses the AWS S3 client against a Cloudflare R2 endpoint when `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` are all set. Keys look like `users/{userId}/{photoId}.jpg` (lines 14–16).

### 9. AI

**VERIFIED.** Providers Gemini, OpenAI, and Anthropic (`src/server/ai.ts` lines 52–64). The model is only asked to explain or estimate. See `09_AI_ARCHITECTURE.md`.

### 10. External integrations

**VERIFIED when configured, otherwise the code returns an error or skips the call.**

| Integration | Code | If unset |
| --- | --- | --- |
| Neon Postgres | `DATABASE_URL` in `src/server/db.ts` line 63 | The app cannot query |
| R2 | `src/server/photos.ts` | Photo upload path is off |
| Resend | `src/server/mail.ts` | Password-recovery mail returns 503 |
| Google sign-in | `src/server/google.ts` | Google routes cannot start |
| Sentry | `src/instrumentation.ts` | No error events are sent |
| Alert webhook | `src/server/alerts.ts` | Alerts are not posted |

### 11. Background processing

**NOT FOUND** as cron, queues, or workers. A request can delete old `ai_requests` rows and can record an alert. See `10_BACKGROUND_JOBS_AND_INTEGRATIONS.md`.

### 12. Deployment

**PARTIALLY VERIFIED.** `package.json` builds with `next build --webpack`. `neon.ts` configures Neon preview buckets. No `.github` workflow files were found. The production URL is named in the Android config. Which git commit Vercel is serving was not re-read from Vercel during this documentation pass. **UNKNOWN** for the exact live commit.

## Technology inventory

| Technology | Purpose | Where | Active? |
| --- | --- | --- | --- |
| Next.js 16.4.1 | Pages and API | `package.json` | Yes |
| React 19.2.8 | Interface | `package.json` | Yes |
| TypeScript | Language | `src` | Yes |
| Tailwind CSS 4 | Styling | `package.json` | Yes |
| `pg` | Postgres driver | `src/server/db.ts` | Yes |
| Neon config package | Preview/bucket config | `neon.ts` | Configured; AI gateway flag is commented out |
| `@aws-sdk/client-s3` | Photo storage | `src/server/photos.ts` | Yes, if R2 env is set |
| `@huggingface/transformers` | On-device speech and a local model | `src/lib/transcribe.ts`, `src/lib/local-trainer.ts` | Code exists. `VoiceLog` and `AppDock` are not imported by a page. **PARTIALLY VERIFIED** as unused by the mounted UI |
| `@sentry/nextjs` | Error reporting | `src/instrumentation.ts` | Only if `SENTRY_DSN` is set |
| `@noble/hashes` | Argon2id for the journal lock | `src/lib/journal-crypto.ts` | Yes, in the browser |
| Vitest | Tests | `package.json` | Dev only |
| Capacitor 7 | Android/iOS shell | `mobile/` | Android shell points at the website. iOS is present and not the backend |
| Zod | Override in `package.json` | Not imported by application routes in this pass | **NOT FOUND** as an app validator |
| Expo / React Native | — | — | **NOT FOUND** |

## What fails if a piece is down

- **Database down:** `errorResponse` in `src/server/http.ts` can answer 503 for connection errors.
- **AI keys missing:** chat tells the person the trainer is unavailable (`src/app/api/ai/chat/route.ts`).
- **Mail missing:** recovery returns 503 (`src/server/mail.ts` lines 12–13).
- **Cookie missing:** the proxy sends the person to sign-in; private APIs return 401.
