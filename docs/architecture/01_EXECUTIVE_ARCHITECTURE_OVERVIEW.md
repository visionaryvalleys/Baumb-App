# Ostin architecture, in plain language

Inspection date: 20 November 2026. This is a read-only description of the repository. No application code was changed.

**VERIFIED** means the claim was read in a source file. **PARTIALLY VERIFIED** means only part of the path was read. **NOT FOUND** means a search did not find it. **UNKNOWN** means the repository cannot answer it.

## What Ostin is

Ostin (the repository folder is Baumb-App, the npm package name is `sreeteish`) is one website. The pages and the server that answers them are the same Next.js application. There is no separate backend program.

A useful picture:

- The **page** is the counter you stand at.
- The **API route** is the receptionist. It is a URL under `/api` that accepts a request and returns JSON.
- The **server module** is the department that does the work.
- The **database** is the filing cabinet. It is Postgres, reached through `DATABASE_URL`.
- The **cookie** `baumb_session` is the wristband that says you already signed in.

## Current shape

**VERIFIED.** One modular monolith (one program, split into folders by job), hosted as serverless functions. Evidence: `package.json` has one app and the script `next build --webpack`. Routes live in `src/app/api`. Server code lives in `src/server`. The database script is `db/schema.sql`, applied from `src/server/db.ts` lines 95–104.

It is not microservices. It is not a separate React Native app. An Android wrapper exists under `mobile/` and loads the website. iOS project files exist and were not treated as a second backend.

## How a click becomes a saved workout

1. You use a page under `src/app/(app)`.
2. `src/components/app-shell.tsx` keeps the signed-in session through `src/lib/session.ts`.
3. The browser calls its own site, for example `PUT /api/data`, and sends the cookie automatically (`credentials` are same-origin).
4. `src/app/api/data/route.ts` calls `getSessionUser()` and reads or writes `user_data` only for that user id.
5. The screen updates from the JSON response and from browser memory (`baumb:v2` in `src/lib/store.ts` line 34).

## Where the pictures are

Mermaid sources are in `docs/architecture/diagrams/`. The same diagrams are copied into the topic files so a Markdown preview can draw them. SVG and PNG files were not produced: this audit did not install a diagram renderer.

Preview: open a `.md` file in an editor that renders Mermaid, or paste a `.mmd` file into [https://mermaid.live](https://mermaid.live).

## Older write-ups that no longer match the code

`docs/architecture/current-system-audit.md` (5 November 2026) says rate limits live only in memory, that gallery and music servers exist, and that AI token use is not stored. This inspection found:

- Shared rate windows in `rate_windows` (`src/server/rate-window.ts`).
- No `src/server/gallery.ts` or `src/server/music.ts`.
- AI call metadata in `ai_requests` (`db/schema.sql` lines 114–129, `src/server/ai-models/services/usage-store.ts`).

## What this pass did not open line by line

Every API route file was listed. Auth, database connection, journal, food visibility, AI task policy, mail, photos, and the app shell were read. Individual workout-screen components were not re-read formula by formula. Calculation correctness is covered by tests, not by this document.
