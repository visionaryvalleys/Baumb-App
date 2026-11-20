# Business logic

## The pattern

**VERIFIED: modular monolith.** One Next.js program. Folders split the jobs. Requests do not hop to another Ostin service. Evidence: a single `package.json`, route files that import `src/server` directly, and no service-to-service URL inside the app.

```mermaid
flowchart TB
  shell[App shell and pages]
  session[Browser session and journal sync]
  calc[src/calculations]
  engine[src/engine]
  api[src/app/api]
  authmod[src/server/auth.ts]
  nutrition[src/server/nutrition]
  aimod[src/server/ai-models]
  db[src/server/db.ts]

  shell --> session
  shell --> calc
  session --> api
  api --> authmod
  api --> nutrition
  api --> aimod
  api --> engine
  nutrition --> calc
  aimod --> db
  nutrition --> db
  authmod --> db
```

## Modules

### Account and session

- Responsibility: who is signed in.
- Files: `src/server/auth.ts`, `src/lib/session.ts`, `src/app/api/auth/**`.
- Entry: sign-in form and `getSessionUser`.
- Database: `users`, `sessions`.
- Talks to: every private route.

### Journal

- Responsibility: one document of profile, workouts, meals, and weights.
- Files: `src/lib/store.ts`, `src/lib/session.ts`, `src/lib/journal-crypto.ts`, `src/app/api/data/route.ts`.
- Entry: `GET` and `PUT /api/data`.
- Database: `user_data`.
- The browser is the editor. The server stores the document and a revision so two devices do not silently overwrite each other (comment in `db/schema.sql` lines 27–28).

### Workout decisions

- Responsibility: targets, readiness, classification. Not the model.
- Files: `src/calculations`, `src/engine/workout`.
- Entry: pages under `src/app/(app)/workout` and `workouts`, and the AI gateway when it explains a decision.
- Database: the journal document, not a separate workout table.

### Nutrition reference and private foods

- Responsibility: search, create, and retire foods.
- Files: `src/server/nutrition/foods.ts`, `src/lib/food-api.ts`, `src/app/api/v1/foods/**`.
- Database: `nutrition.foods` and child tables.
- Shared rows have a null owner. Private rows use the session id.

### Recipes

- Files: `src/server/nutrition/recipes.ts`, `src/calculations/recipe-math.ts`, `src/app/api/v1/recipes/**`.
- Totals are computed in `recipe-math`, then a snapshot can be stored so later edits do not rewrite history (`db/schema.sql` lines 290–307).

### Packaged products

- Files: `src/server/nutrition/products.ts`, `label-read.ts`, `src/app/api/v1/products/**`.
- A label is stored after the person confirms it (comment lines 310–312).

### Board

- Files: `src/app/api/leaderboard/route.ts`, `src/lib/board-client.ts`, `src/server/board-report.ts`.
- The client sends counts. The server writes `board_scores` for the session user only (route lines 100–131).

### AI gateway

- Files: `src/server/ai-gateway`, `src/server/ai-models`.
- It calls engines first and may ask a model to explain. It does not let the model write the journal by itself.

## Execution order for a normal save

Page state changes, the session module waits briefly, `PUT /api/data` checks the cookie and the shape, then one SQL statement writes `user_data`.
