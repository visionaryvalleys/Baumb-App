# Deployment and infrastructure

## How code is built

**VERIFIED** in `package.json`:

- `npm run dev` runs `next dev`.
- `npm run build` runs `next build --webpack`.
- `npm start` runs `next start`.
- `npm test` runs `vitest run`.

`next.config.ts` marks `pg`, the S3 client, `onnxruntime-node`, and `sharp` as server-external packages. It does not set custom security headers.

## How code reaches production

```mermaid
flowchart LR
  dev[Developer machine]
  git[Git repository]
  vercel[Vercel build: next build --webpack]
  site[https://baumb-app.vercel.app]
  neon[Neon Postgres via DATABASE_URL]
  apk[Capacitor Android shell loads the site URL]

  dev --> git
  git --> vercel
  vercel --> site
  site --> neon
  apk --> site
```

**PARTIALLY VERIFIED.** The Android config names the production URL (`mobile/capacitor.config.json` lines 6–8). Vercel and Neon are the intended hosts from `neon.ts` and from prior project docs. This pass did not call Vercel or Neon, so the live commit and the live database branch id are **UNKNOWN** here. No GitHub Actions file was found under `.github`.

There is no `staging` script and no second `DATABASE_URL` name in code. **NOT FOUND.** One environment variable selects the database.

## Environment variable names

Values are not listed.

| Name | Used by |
| --- | --- |
| `DATABASE_URL` | `src/server/db.ts` |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | `src/server/ai.ts` |
| `AI_PROVIDER` | Chooses the provider |
| `GEMINI_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_MODEL` | Default model name |
| `*_MODEL_<TASK>` | Per-task model (`model-router.ts`) |
| `AI_FOOD_EFFORT`, `AI_CHAT_EFFORT` | Effort hint |
| `AI_MAX_STREAMS`, `AI_MAX_CONCURRENCY` | In-process semaphores |
| `RESEND_API_KEY`, `EMAIL_FROM` | Mail |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Photos |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Error reporting |
| `ALERT_WEBHOOK_URL` | Optional alert POST |
| `NODE_ENV` | Secure cookie and rate-limit backend |

## Mobile packaging

`mobile/` is Capacitor. `npm` script `apk` syncs and builds a debug APK (`mobile/package.json`). The WebView loads the deployed site. Building the APK does not build a second API.

## Database hosting

`neon.ts` sets preview behaviour: a private bucket named `uploads`, and the AI gateway flag left commented. Schema changes in git take effect when a server process runs `ensureSchema`, which executes the whole `db/schema.sql`. That is the migration mechanism. It is not a versioned migration history.
