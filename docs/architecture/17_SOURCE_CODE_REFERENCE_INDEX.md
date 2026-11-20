# Source index

Line numbers refer to the files as read on 20 November 2026. They will drift if those lines are edited.

## Inspected and cited

| Path | What it establishes |
| --- | --- |
| `package.json` | Next.js 16.4.1, React 19, `pg`, Sentry, S3 client, Hugging Face, scripts |
| `next.config.ts` | Webpack server externals, no security-header block |
| `neon.ts` | Preview bucket config, AI gateway commented out |
| `src/proxy.ts` | Cookie presence gate, lines 6–14 |
| `src/server/db.ts` | Pool, TLS setting, `ensureSchema`, lines 9–110 |
| `src/server/auth.ts` | scrypt, cookie, session SQL, lines 7–80 |
| `src/server/http.ts` | Origin check, JSON limit, error mapping, rate-limit wrapper |
| `src/server/rate-window.ts` | Shared hashed windows |
| `src/server/limits.ts` | Per-user limit helper |
| `src/server/alerts.ts`, `monitor.ts`, `instrumentation.ts` | Error reporting |
| `src/server/ai.ts` | Provider order |
| `src/server/gemini.ts`, `openai.ts`, `anthropic.ts` | Default model names and HTTP calls |
| `src/server/ai-models/tasks.ts` | Four tasks and policies |
| `src/server/ai-models/services/model-router.ts` | Failover and per-task model env |
| `src/server/ai-models/services/usage-store.ts` | `ai_requests` counts and 90-day delete |
| `src/server/mail.ts` | Resend |
| `src/server/photos.ts` | R2 keys |
| `src/server/google.ts` | Google OAuth, read for env names |
| `src/server/foods.ts` | Empty legacy catalogue |
| `src/server/nutrition/foods.ts` | `VISIBLE` predicate, line 53 |
| `src/app/api/**/route.ts` | 38 route files, methods listed in `06_API_ARCHITECTURE.md` |
| `src/app/api/data/route.ts` | Journal read and write |
| `src/app/api/auth/signin/route.ts`, `signup/route.ts`, `me/route.ts`, `signout/route.ts` | Account lifecycle |
| `src/app/api/leaderboard/route.ts` | Board writes for the session user |
| `src/lib/session.ts` | Client sync, retry, delay |
| `src/lib/store.ts` | `baumb:v2` |
| `src/lib/journal-crypto.ts` | Argon2id parameters |
| `src/components/app-shell.tsx` | Mounted shell |
| `src/app/(app)/layout.tsx` | Shell wraps signed-in pages |
| `db/schema.sql` | All tables in the database docs |
| `mobile/capacitor.config.json` | WebView URL |
| `mobile/package.json` | Capacitor scripts |

## Searched, not found

| Search | Result |
| --- | --- |
| `.github/**/*.yml` | No CI workflow |
| `src/server/gallery.ts`, `music.ts` | Files absent |
| JWT, refresh token | No implementation in `auth.ts` |
| Stripe, cron, queue worker | No implementation |
| `CREATE POLICY` in `schema.sql` | No row-level security |
| Page imports of `AppDock` or `VoiceLog` | Only their own files |

## Read only in part

Nutrition recipe and product route bodies, Google callback steps, account-deletion SQL, and individual workout page components. Their existence and entry points are verified. Every branch inside them was not re-read for this document.

## Diagrams

`docs/architecture/diagrams/01-system.mmd` through `10-journey.mmd`.
