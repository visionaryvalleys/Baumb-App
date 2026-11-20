# Database architecture

**VERIFIED** from `db/schema.sql` and `src/server/db.ts`. There is no migration folder and no migration runner. **NOT FOUND.** The schema is applied by `ensureSchema()` the first time a process runs `query()` (`src/server/db.ts` lines 95–110). The SQL uses `CREATE TABLE IF NOT EXISTS`, so running it again does not wipe rows.

Database: Postgres. Hosting is Neon when `DATABASE_URL` points there. Row-level security policies: **NOT FOUND** in `db/schema.sql`. Ownership is enforced by the application putting the session user id into SQL.

Views, triggers, and stored procedures: **NOT FOUND** in `db/schema.sql`. One extension is created: `pg_trgm` (line 139), used by search indexes.

## How to read a table entry

A **primary key** is the column that identifies one row. A **foreign key** means "this id must exist in another table." `ON DELETE CASCADE` means deleting the parent deletes the child.

Sensitive means the column can identify a person or hold their private record.

## Account and journal

### `users` (lines 2–16)

The account. Primary key `id` (UUID). Unique `email`. Password is `password_hash` (scrypt string), which may be null for a Google-only account. Also `name`, `age_confirmed`, `ai_consent_at`, `google_sub`, `created_at`, `last_sign_in_at`. Sensitive: yes.

### `sessions` (lines 18–25)

One signed-in browser. Primary key `token_hash` (SHA-256 of the cookie, not the cookie itself). Foreign key `user_id` → `users`. `expires_at` is checked in `getSessionUser` (`src/server/auth.ts` line 67). Sensitive: the hash is a credential.

### `user_data` (lines 30–35)

One JSON document per person: `state_json`, `revision`, `updated_at`. Primary key `user_id`. This is the workout and meal journal. Sensitive: yes, even when the JSON is ciphertext.

### `password_resets` (lines 97–110)

One-time reset. Stores hashes (`otp_hash`, `ticket_hash`), not the raw code. Foreign key `user_id`. Sensitive: yes (email plus hashes).

### `board_scores`, `board_award`, `board_reports` (lines 61–94)

Public-board totals, a single winner row (`board_award.id` must be 1), and name reports. Scores store a display name and counts, not the journal. Reports store both user ids. Sensitive: names and ids.

### `ai_requests` (lines 114–129)

One row per model call: task, provider, model, token counts, latency, status. The comment says the prompt and the answer are not stored. `user_id` may be null for shared work. Rows older than 90 days are deleted by `usage-store.ts` lines 23–26. Sensitive: linkage to a user, not the meal text.

### `rate_windows` (lines 385–390)

Shared limiter. Primary key `bucket` is a hash, not the email (`src/server/rate-window.ts`). Not personal content.

### `ops_alerts` (lines 393–398)

Fixed alert sentences. Not personal content.

### Legacy `foods` and `food_keys` (lines 37–58)

Still created by the schema. `getFoodCatalogue()` in `src/server/foods.ts` lines 42–45 returns an empty list and does not query them. **VERIFIED** as schema present and unread by that function. The live catalogue is `nutrition.foods`.

## Nutrition schema

Created at line 138. A row with `owner_user_id` null is a shared reference food or standard recipe. A row with an owner is private to that person (comment lines 136–137 and 310–312).

| Table | Purpose | Sensitive |
| --- | --- | --- |
| `nutrition.food_sources` | Citation (ICMR, IFCT, label, and so on) | No |
| `nutrition.nutrients` | Nutrient dictionary | No |
| `nutrition.foods` | A food in one physical state | Owner id when private |
| `nutrition.food_aliases` | Search names | No, except they hang off a private food |
| `nutrition.food_nutrient_facts` | Numbers per 100 g or 100 ml, with a validity window | Can be a person's entry |
| `nutrition.food_portions` | Household measures in grams | Same |
| `nutrition.recipes` | Versioned recipe. Null owner means a standard recipe | Owner when personal |
| `nutrition.recipe_ingredients` | Lines on a recipe | Follows the recipe |
| `nutrition.recipe_yields` | Cooked weight and discarded fat | Follows the recipe |
| `nutrition.recipe_nutrition_snapshots` | Frozen totals so later fact changes do not rewrite history | Follows the recipe |
| `nutrition.brands` | Private brand name | Yes, owner required |
| `nutrition.products` | One package | Yes, owner required |
| `nutrition.product_barcodes` | GTIN for that person's product | Yes |
| `nutrition.product_label_versions` | A confirmed label, never updated in place | Yes |
| `nutrition.product_nutrient_facts` | Numbers printed on that label version | Yes |

Visibility in code: `src/server/nutrition/foods.ts` line 53. Shared foods must be `active`. The owner's foods may be `active` or `provisional`.

## Data lifecycle

- **Create account:** insert `users`, then a `sessions` row.
- **Use the app:** journal updates `user_data` for that id. Foods, recipes, and products insert into `nutrition.*` with `owner_user_id`.
- **AI call:** insert `ai_requests` metadata. The question is not a column.
- **90 days:** AI metadata rows are deleted. The journal is not deleted by that statement.
- **Delete account:** `DELETE /api/auth/account` exists. Foreign keys use `ON DELETE CASCADE` from `users`, so child rows go with the user. Photo objects are deleted in `src/server/photos.ts` when that path runs. **PARTIALLY VERIFIED** (route and cascade exist; the account route body was not re-read line by line in this pass).

## What was not inferred

No extra tables were added to this document beyond `db/schema.sql`. Production row counts were not queried for this write-up.
