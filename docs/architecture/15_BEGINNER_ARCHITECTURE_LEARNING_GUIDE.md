# Learning guide

Read this after `01_EXECUTIVE_ARCHITECTURE_OVERVIEW.md`. Each section is the same component, explained as if the words were new, without dropping the real file names.

## Page

**What.** The screen, built with React, in `src/app`.

**Why.** People need something to tap.

**Receives.** Clicks, typing, and JSON from the API.

**Sends.** `fetch` calls to `/api/...`.

**If it fails.** The screen shows an error or the sync status `error`. The database is unchanged until a save succeeds.

**Analogy.** The counter in a shop.

## API route

**What.** A function that runs when a URL is called. Files named `route.ts`.

**Why.** The page should not talk to the database itself. The server can check who you are.

**Receives.** HTTP method, JSON body, cookie.

**Sends.** JSON, or a stream for trainer chat.

**Analogy.** The receptionist.

## Cookie session

**What.** A wristband named `baumb_session`. The database keeps a fingerprint of it, not the wristband.

**Why.** So you do not type your password on every tap.

**If it fails.** You are sent to sign in, or the API says 401.

**Analogy.** A coat-check ticket. The shop keeps the stub number, not a photocopy of your keys.

## Server module

**What.** TypeScript in `src/server` that the route calls.

**Why.** So the rules live in one place.

**Analogy.** The kitchen. The receptionist does not cook.

## Database

**What.** Postgres tables described in `db/schema.sql`.

**Why.** The phone can be lost. The account has to live somewhere else.

**Analogy.** A filing cabinet with labelled folders. `users` is the folder of people. `user_data` is each person's notebook.

## Calculation module

**What.** `src/calculations` and `src/engine`.

**Why.** Calories and workout loads must be the same every time. A language model is not used for those sums.

**Analogy.** A calculator on the counter. The optional assistant (AI) may explain the result and may not replace the calculator.

## Object storage

**What.** Photo files in Cloudflare R2, if configured.

**Why.** Stuffing photos into the journal document makes the notebook huge.

**Analogy.** A locked cupboard for pictures. The notebook only stores the label on the box.

## The path of one save

You change a workout. The page holds it in memory. Less than a second later the session code sends the notebook to `PUT /api/data`. The receptionist checks the wristband, the kitchen checks the notebook still has the required sections, and the cabinet replaces that person's notebook and bumps the revision number. The page then says the save worked.
