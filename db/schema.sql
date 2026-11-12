-- Ostin schema for Postgres (Neon). Applied automatically on first connection. Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_sign_in_at TIMESTAMPTZ,
  age_confirmed   BOOLEAN NOT NULL DEFAULT FALSE,
  ai_consent_at   TIMESTAMPTZ
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS age_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS music_service TEXT;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions (user_id);

-- Profile, plans, workouts, meals, weigh-ins and the rest of a user's app data, one JSON document.
-- Revision increments on every save so two devices can't silently overwrite each other.
-- Progress photos are not stored here; their bytes live in object storage and this document keeps the key.
CREATE TABLE IF NOT EXISTS user_data (
  user_id    UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  state_json JSONB NOT NULL,
  revision   INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS foods (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  aliases       TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  calories      NUMERIC(7, 1) NOT NULL,
  protein_g     NUMERIC(6, 2) NOT NULL,
  carbs_g       NUMERIC(6, 2) NOT NULL,
  fat_g         NUMERIC(6, 2) NOT NULL,
  fiber_g       NUMERIC(6, 2) NOT NULL,
  servings_json TEXT NOT NULL DEFAULT '[]',
  source        TEXT NOT NULL,
  priority      SMALLINT NOT NULL DEFAULT 1,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_keys (
  key_text   TEXT PRIMARY KEY,
  food_id    TEXT REFERENCES foods (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_keys_food_id ON food_keys (food_id);

-- Public workout counts for the shared board. The journal itself stays in user_data.
CREATE TABLE IF NOT EXISTS board_scores (
  user_id       UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  display_name  TEXT NOT NULL,
  workout_count INT NOT NULL DEFAULT 0,
  workout_days  INT NOT NULL DEFAULT 0,
  eligible      BOOLEAN NOT NULL DEFAULT FALSE,
  g_balance     INT NOT NULL DEFAULT 0,
  week_count    INT NOT NULL DEFAULT 0,
  week_start    DATE,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE board_scores ADD COLUMN IF NOT EXISTS week_count INT NOT NULL DEFAULT 0;
ALTER TABLE board_scores ADD COLUMN IF NOT EXISTS week_start DATE;

CREATE TABLE IF NOT EXISTS board_award (
  id              INT PRIMARY KEY CHECK (id = 1),
  winner_user_id  UUID,
  winner_name     TEXT,
  workout_count   INT NOT NULL DEFAULT 0,
  announced_at    TIMESTAMPTZ
);
INSERT INTO board_award (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Gallery is a follow-based feed. A post is visible to its author and to people who follow that author.
-- Private progress photos stay in user_data. Media bytes live in gallery_media unless object storage is configured.
CREATE TABLE IF NOT EXISTS follows (
  follower_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX IF NOT EXISTS follows_following_id ON follows (following_id);

CREATE TABLE IF NOT EXISTS gallery_posts (
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('daily', 'quarter', 'reel')),
  quarter      SMALLINT CHECK (quarter IS NULL OR (quarter BETWEEN 1 AND 4)),
  year         SMALLINT,
  caption      TEXT NOT NULL DEFAULT '',
  object_key   TEXT,
  content_type TEXT,
  duration_sec NUMERIC(5, 1),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_posts_user_created ON gallery_posts (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS gallery_posts_one_quarter
  ON gallery_posts (user_id, year, quarter)
  WHERE kind = 'quarter';

CREATE TABLE IF NOT EXISTS gallery_media (
  post_id      UUID PRIMARY KEY REFERENCES gallery_posts (id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  bytes        BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS gallery_comments (
  id         UUID PRIMARY KEY,
  post_id    UUID NOT NULL REFERENCES gallery_posts (id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gallery_comments_post_created ON gallery_comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS music_tracks (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  artist     TEXT NOT NULL DEFAULT '',
  source     TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  artwork_url TEXT NOT NULL DEFAULT '',
  audio_url   TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS artwork_url TEXT NOT NULL DEFAULT '';
ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS audio_url TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS music_tracks_user_created ON music_tracks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS music_playlists (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS music_playlists_user ON music_playlists (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS music_playlist_tracks (
  playlist_id UUID NOT NULL REFERENCES music_playlists (id) ON DELETE CASCADE,
  track_id    UUID NOT NULL REFERENCES music_tracks (id) ON DELETE CASCADE,
  position    INT NOT NULL DEFAULT 0,
  PRIMARY KEY (playlist_id, track_id)
);

-- One-time password reset. The code and the page link are stored only as hashes.
CREATE TABLE IF NOT EXISTS password_resets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  otp_hash    TEXT NOT NULL,
  ticket_hash TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  arrived_at  TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  used_at     TIMESTAMPTZ,
  attempts    INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets (user_id);

-- One row per AI model call: the task, who it was for (null for shared work such as food lookup), which provider and model
-- answered, tokens used and the outcome. No prompt or answer text. The app deletes rows older than 90 days.
CREATE TABLE IF NOT EXISTS ai_requests (
  id            UUID PRIMARY KEY,
  user_id       UUID REFERENCES users (id) ON DELETE CASCADE,
  task          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ok', 'failed')),
  provider      TEXT,
  model         TEXT,
  failed_over   TEXT NOT NULL DEFAULT '',
  input_tokens  INT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  total_tokens  INT NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  latency_ms    INT,
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ai_requests_created ON ai_requests (created_at);
CREATE INDEX IF NOT EXISTS ai_requests_user_task_created ON ai_requests (user_id, task, created_at) WHERE user_id IS NOT NULL;

-- ───────────────────────────── Nutrition: foods, recipes, products ─────────────────────────────
-- The `nutrition` schema separates identity (what a food is, in which state) from numbers (nutrient facts, each with
-- its basis, method, quality and validity window) and from portions. Nothing is ever overwritten: a corrected value
-- closes the old fact (valid_to) and inserts a new one, so a meal logged last year still points at the fact it used.
-- A row with owner_user_id is private to that person; NULL means a shared reference food.
CREATE SCHEMA IF NOT EXISTS nutrition;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Where values come from. kind tells the calculator how much to trust the numbers by default.
CREATE TABLE IF NOT EXISTS nutrition.food_sources (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  publisher   TEXT,
  edition     TEXT,
  url         TEXT,
  licence     TEXT,
  kind        TEXT NOT NULL CHECK (kind IN ('reference_table', 'derived', 'user_entry', 'ai_estimate', 'product_label', 'recipe')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nutrition.nutrients (
  code           TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  unit           TEXT NOT NULL CHECK (unit IN ('kcal', 'g', 'mg', 'ug')),
  display_places INT  NOT NULL DEFAULT 1 CHECK (display_places BETWEEN 0 AND 4),
  required       BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order     INT  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS nutrition.foods (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The id the app used before (nin-rice, indb-asc313) so old meal logs still resolve. NULL for new foods.
  legacy_id            TEXT UNIQUE,
  canonical_name       TEXT NOT NULL CHECK (length(canonical_name) BETWEEN 1 AND 160),
  food_group           TEXT,
  -- The physical state the nutrient facts describe. Never guessed: 'unknown' is allowed and shown as such.
  state                TEXT NOT NULL CHECK (state IN ('raw', 'cooked', 'boiled', 'steamed', 'fried', 'roasted', 'baked', 'dried', 'soaked', 'as_served', 'as_packaged', 'unknown')),
  edible_portion_basis TEXT NOT NULL DEFAULT 'edible_portion' CHECK (edible_portion_basis IN ('edible_portion', 'as_purchased')),
  -- Density in g/ml for liquids measured by volume. NULL means volume portions are not available for this food.
  density_g_per_ml     NUMERIC(8, 4) CHECK (density_g_per_ml IS NULL OR density_g_per_ml > 0),
  owner_user_id        UUID REFERENCES users (id) ON DELETE CASCADE,
  source_id            TEXT NOT NULL REFERENCES nutrition.food_sources (id),
  source_ref           TEXT,
  -- provisional = waiting for the owner to confirm (AI proposals); active = usable; retired = hidden from search but kept for history.
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'provisional', 'retired')),
  confirmed_at         TIMESTAMPTZ,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nutrition_foods_owner ON nutrition.foods (owner_user_id, status);
CREATE INDEX IF NOT EXISTS nutrition_foods_source_ref ON nutrition.foods (source_id, source_ref);

-- Every name someone might type, normalised with the same rule the browser uses (alias_key = foodKey(alias)).
CREATE TABLE IF NOT EXISTS nutrition.food_aliases (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  food_id     UUID NOT NULL REFERENCES nutrition.foods (id) ON DELETE CASCADE,
  alias       TEXT NOT NULL CHECK (length(alias) BETWEEN 1 AND 120),
  alias_key   TEXT NOT NULL CHECK (length(alias_key) BETWEEN 1 AND 80),
  language    TEXT NOT NULL DEFAULT 'und',
  region      TEXT,
  alias_type  TEXT NOT NULL CHECK (alias_type IN ('canonical', 'common', 'regional', 'spelling', 'brand')),
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (food_id, alias_key)
);
CREATE INDEX IF NOT EXISTS nutrition_food_aliases_key ON nutrition.food_aliases (alias_key);
CREATE INDEX IF NOT EXISTS nutrition_food_aliases_trgm ON nutrition.food_aliases USING gin (alias_key gin_trgm_ops);

CREATE TABLE IF NOT EXISTS nutrition.food_nutrient_facts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  food_id            UUID NOT NULL REFERENCES nutrition.foods (id) ON DELETE CASCADE,
  nutrient_code      TEXT NOT NULL REFERENCES nutrition.nutrients (code),
  value_per_100      NUMERIC(14, 6) NOT NULL CHECK (value_per_100 >= 0),
  reference_basis    TEXT NOT NULL CHECK (reference_basis IN ('per_100_g', 'per_100_ml')),
  original_value     NUMERIC(16, 6),
  original_unit      TEXT,
  -- For carbohydrate only: 'available' (IFCT convention, excludes fibre), 'total' (includes fibre) or 'by_difference'.
  carbohydrate_basis TEXT CHECK (carbohydrate_basis IS NULL OR carbohydrate_basis IN ('available', 'total', 'by_difference')),
  method             TEXT NOT NULL CHECK (method IN ('analysed', 'calculated_from_recipe', 'derived_from_energy', 'label', 'ai_estimate', 'user_entered')),
  quality_status     TEXT NOT NULL CHECK (quality_status IN ('verified', 'provisional', 'disputed')),
  valid_from         TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_to           TIMESTAMPTZ,
  source_id          TEXT REFERENCES nutrition.food_sources (id),
  source_ref         TEXT,
  created_by_user_id UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nutrition_food_nutrient_current ON nutrition.food_nutrient_facts (food_id, nutrient_code) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS nutrition_food_nutrient_food ON nutrition.food_nutrient_facts (food_id);

CREATE TABLE IF NOT EXISTS nutrition.food_portions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  food_id            UUID NOT NULL REFERENCES nutrition.foods (id) ON DELETE CASCADE,
  label              TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  unit_code          TEXT,
  grams              NUMERIC(10, 3) NOT NULL CHECK (grams > 0),
  preparation_state  TEXT NOT NULL CHECK (preparation_state IN ('raw', 'cooked', 'boiled', 'steamed', 'fried', 'roasted', 'baked', 'dried', 'soaked', 'as_served', 'as_packaged', 'unknown')),
  measurement_method TEXT NOT NULL CHECK (measurement_method IN ('weighed', 'reference_table', 'estimated', 'user_entered', 'ai_estimate')),
  confidence_status  TEXT NOT NULL CHECK (confidence_status IN ('verified', 'provisional', 'disputed')),
  sort_order         INT NOT NULL DEFAULT 0,
  source_id          TEXT REFERENCES nutrition.food_sources (id),
  retired_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nutrition_food_portions_food ON nutrition.food_portions (food_id);
CREATE UNIQUE INDEX IF NOT EXISTS nutrition_food_portions_live ON nutrition.food_portions (food_id, lower(label)) WHERE retired_at IS NULL;

-- Recipes. One row per version: editing a published recipe inserts version n+1 in the same family and archives
-- the old row, which stays readable so meals logged from it keep resolving. owner_user_id NULL = Ostin standard recipe.
CREATE TABLE IF NOT EXISTS nutrition.recipes (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id          UUID NOT NULL,
  version            INT  NOT NULL DEFAULT 1 CHECK (version >= 1),
  owner_user_id      UUID REFERENCES users (id) ON DELETE CASCADE,
  name               TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description        TEXT,
  cuisine            TEXT,
  recipe_type        TEXT NOT NULL CHECK (recipe_type IN ('standard', 'user')),
  preparation_method TEXT NOT NULL CHECK (preparation_method IN ('raw', 'cooked', 'boiled', 'steamed', 'fried', 'roasted', 'baked', 'dried', 'soaked', 'as_served', 'as_packaged', 'unknown')),
  status             TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (family_id, version)
);
CREATE INDEX IF NOT EXISTS nutrition_recipes_owner ON nutrition.recipes (owner_user_id, status);

CREATE TABLE IF NOT EXISTS nutrition.recipe_ingredients (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id        UUID NOT NULL REFERENCES nutrition.recipes (id) ON DELETE CASCADE,
  food_id          UUID NOT NULL REFERENCES nutrition.foods (id),
  quantity         NUMERIC(12, 4) NOT NULL CHECK (quantity > 0),
  unit             TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'portion')),
  portion_id       UUID REFERENCES nutrition.food_portions (id),
  -- Mass in the batch. NULL only for a millilitre food whose density is not known.
  converted_grams  NUMERIC(12, 4) CHECK (converted_grams IS NULL OR converted_grams > 0),
  -- The food record's state when it was added (dry, raw, boiled…). Dry rice and boiled rice are different foods.
  ingredient_state TEXT NOT NULL,
  sequence_number  INT NOT NULL DEFAULT 0,
  optional         BOOLEAN NOT NULL DEFAULT FALSE,
  note             TEXT
);
CREATE INDEX IF NOT EXISTS nutrition_recipe_ingredients_recipe ON nutrition.recipe_ingredients (recipe_id, sequence_number);

CREATE TABLE IF NOT EXISTS nutrition.recipe_yields (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id                UUID NOT NULL UNIQUE REFERENCES nutrition.recipes (id) ON DELETE CASCADE,
  -- NULL = not measured; the calculator then assumes the ingredients' total weight and says so.
  final_cooked_weight_g    NUMERIC(12, 4) CHECK (final_cooked_weight_g IS NULL OR final_cooked_weight_g > 0),
  serving_count            NUMERIC(8, 2)  CHECK (serving_count IS NULL OR serving_count > 0),
  average_serving_weight_g NUMERIC(12, 4),
  -- Oil or fat drained or left in the pan, subtracted from the totals at 9 kcal/g.
  discarded_fat_g          NUMERIC(10, 4) CHECK (discarded_fat_g IS NULL OR discarded_fat_g >= 0),
  yield_method             TEXT NOT NULL CHECK (yield_method IN ('measured', 'documented', 'estimated', 'assumed_no_change')),
  yield_confidence         TEXT NOT NULL CHECK (yield_confidence IN ('verified', 'provisional')),
  notes                    TEXT
);

-- Every calculation is kept with the exact inputs it used, so a later change to an ingredient's facts never rewrites
-- a logged meal. Values are decimal strings inside JSON, as everywhere else.
CREATE TABLE IF NOT EXISTS nutrition.recipe_nutrition_snapshots (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id             UUID NOT NULL REFERENCES nutrition.recipes (id) ON DELETE CASCADE,
  recipe_version        INT  NOT NULL,
  calculation_version   TEXT NOT NULL,
  ingredient_snapshot   JSONB NOT NULL,
  final_weight_g        NUMERIC(12, 4) NOT NULL,
  yield_method          TEXT NOT NULL,
  serving_count         NUMERIC(8, 2),
  total_nutrients       JSONB NOT NULL,
  per_100g_nutrients    JSONB NOT NULL,
  per_serving_nutrients JSONB,
  incomplete            JSONB NOT NULL DEFAULT '[]'::jsonb,
  warnings              JSONB NOT NULL DEFAULT '[]'::jsonb,
  calculated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nutrition_recipe_snapshots_recipe ON nutrition.recipe_nutrition_snapshots (recipe_id, calculated_at DESC);

-- Engine Three. A product is one branded package in one market, private to the person who entered it.
-- A new formulation is a new label version; old facts are never updated. There is no shared contribution
-- queue: a label is stored only after that person confirms every number, so nothing unverified is written.
CREATE TABLE IF NOT EXISTS nutrition.brands (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  brand_name        TEXT NOT NULL CHECK (length(brand_name) BETWEEN 1 AND 120),
  normalized_name   TEXT NOT NULL CHECK (length(normalized_name) BETWEEN 1 AND 120),
  country_of_origin TEXT,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (owner_user_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS nutrition.products (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  brand_id         UUID NOT NULL REFERENCES nutrition.brands (id),
  product_name     TEXT NOT NULL CHECK (length(product_name) BETWEEN 1 AND 160),
  variant          TEXT,
  category         TEXT,
  market_country   TEXT NOT NULL DEFAULT 'IN',
  package_quantity NUMERIC(12, 4) CHECK (package_quantity IS NULL OR package_quantity > 0),
  package_unit     TEXT CHECK (package_unit IS NULL OR package_unit IN ('g', 'ml', 'count')),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'discontinued', 'review')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nutrition_products_owner ON nutrition.products (owner_user_id, status);
CREATE INDEX IF NOT EXISTS nutrition_products_name_trgm ON nutrition.products USING gin (lower(product_name) gin_trgm_ops);

-- Text, not an integer, so a leading zero survives. One barcode belongs to one of this person's products.
CREATE TABLE IF NOT EXISTS nutrition.product_barcodes (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id     UUID NOT NULL REFERENCES nutrition.products (id) ON DELETE CASCADE,
  owner_user_id  UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  gtin           TEXT NOT NULL CHECK (gtin ~ '^[0-9]{8}$' OR gtin ~ '^[0-9]{12}$' OR gtin ~ '^[0-9]{13}$' OR gtin ~ '^[0-9]{14}$'),
  barcode_type   TEXT NOT NULL CHECK (barcode_type IN ('GTIN-8', 'GTIN-12', 'GTIN-13', 'GTIN-14')),
  market_country TEXT NOT NULL,
  verified       BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (owner_user_id, gtin)
);

CREATE TABLE IF NOT EXISTS nutrition.product_label_versions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id           UUID NOT NULL REFERENCES nutrition.products (id) ON DELETE CASCADE,
  version              INT NOT NULL CHECK (version >= 1),
  serving_size_value   NUMERIC(12, 4) NOT NULL CHECK (serving_size_value > 0),
  serving_size_unit    TEXT NOT NULL CHECK (serving_size_unit IN ('g', 'ml', 'piece')),
  -- Grams of one piece or scoop, only when the label states it. Never a guessed universal scoop weight.
  serving_grams        NUMERIC(12, 4) CHECK (serving_grams IS NULL OR serving_grams > 0),
  servings_per_pack    NUMERIC(8, 2) CHECK (servings_per_pack IS NULL OR servings_per_pack > 0),
  nutrition_basis      TEXT NOT NULL CHECK (nutrition_basis IN ('per_100_g', 'per_100_ml', 'per_serving')),
  ingredient_list      TEXT,
  allergen_statement   TEXT,
  label_image_ref      TEXT,
  captured_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status  TEXT NOT NULL CHECK (verification_status IN ('unverified', 'user_confirmed', 'reviewed')),
  UNIQUE (product_id, version)
);
CREATE INDEX IF NOT EXISTS nutrition_label_versions_product ON nutrition.product_label_versions (product_id, version DESC);

-- The numbers as printed, on the basis the label used. Per-100 g is derived when it is read, not stored over these.
CREATE TABLE IF NOT EXISTS nutrition.product_nutrient_facts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label_version_id UUID NOT NULL REFERENCES nutrition.product_label_versions (id) ON DELETE CASCADE,
  nutrient_code    TEXT NOT NULL REFERENCES nutrition.nutrients (code),
  value            NUMERIC(14, 6) NOT NULL CHECK (value >= 0),
  unit             TEXT NOT NULL,
  declared_basis   TEXT NOT NULL CHECK (declared_basis IN ('per_100_g', 'per_100_ml', 'per_serving')),
  original_text    TEXT,
  verified         BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (label_version_id, nutrient_code)
);
