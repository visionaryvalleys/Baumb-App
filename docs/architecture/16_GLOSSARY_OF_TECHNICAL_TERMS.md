# Glossary

Terms as they are used in this repository.

**API.** A URL on this same website that the page calls for data or to save something. Example: `/api/auth/signin`.

**Route handler.** The function in `route.ts` that runs for one URL.

**JSON.** A text format for structured data. The APIs speak JSON.

**Cookie.** A small value the browser stores and resends. `baumb_session` is httpOnly, so page scripts cannot read it.

**Session.** The server-side record that a cookie is still valid. Stored in `sessions`.

**JWT.** A signed token some apps put in a header. Ostin does not use one.

**Hash.** A one-way fingerprint. The session table stores a SHA-256 hash of the cookie. Passwords use scrypt, which is a slow hash on purpose.

**Primary key.** The column that identifies one row, usually `id`.

**Foreign key.** A column that must match a row in another table, usually `user_id` or `owner_user_id`.

**SQL.** The language the server uses to talk to Postgres. Queries are parameterised (`$1`, `$2`), not built by pasting user text into the statement.

**Postgres.** The database engine. Neon is the hosted Postgres used when `DATABASE_URL` points there.

**Schema.** The description of tables. Here it is the file `db/schema.sql`, and also the Postgres schema named `nutrition`.

**Migration.** A versioned change script. This repo does not have that folder. It re-runs `schema.sql` safely with `IF NOT EXISTS`.

**Row-level security.** A database rule that hides other people's rows even if the application forgets. Not enabled here.

**Monolith.** One deployable program. Ostin is one.

**Modular monolith.** That one program, split into folders with clear jobs.

**Serverless.** The host starts a copy of the program when a request arrives and may freeze it after. Vercel does this for Next.js. Each copy has its own memory, which is why shared limits use the database.

**Middleware / proxy.** Code that runs before the page. In this app it is `src/proxy.ts`, and it only looks for the cookie.

**Same-origin.** The page and the API are the same site. Another website cannot read the cookie.

**Rate limit.** A cap on how many times an action can happen in a time window.

**Semaphore.** A cap on how many AI calls run at once inside one server process.

**Deterministic.** The same inputs always produce the same outputs. The calculators are deterministic. The model is not.

**Provider.** An outside AI company. Gemini, OpenAI, or Anthropic.

**Failover.** If the first provider fails in a retryable way, try the next.

**Ciphertext.** Scrambled bytes. The journal can be encrypted in the browser before it is stored.

**Revision.** A number on `user_data` that goes up every save so two devices can detect a clash.

**WebView.** The Android app's browser window. Capacitor opens the real website inside it.

**DSN.** The address Sentry gives an app so it knows where to send errors. Not set means nothing is sent.
