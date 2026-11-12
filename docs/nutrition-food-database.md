# Food database (Engine One)

The food database separates **what a food is** from **what its numbers are** and **how it is measured**, following
`baumb_food_recipe_product_database_implementation_guide.md`. Tables live in the Postgres schema `nutrition` and are
created by `db/schema.sql` on first connection. Reference rows are loaded once by `src/server/nutrition/seed.ts`.

## Rules the code enforces

- **Never invent a value.** A nutrient the source does not give is absent, not 0. A food without a household portion
  is grams-only. The calculator reports every nutrient it could not compute (`incomplete`).
- **Identity ≠ nutrition.** `nutrition.foods` holds the name and state; `nutrition.food_nutrient_facts` holds each
  number with its basis, method, quality and validity window.
- **Explicit state.** Every food has a `state` (raw, cooked, boiled, steamed, fried, roasted, baked, dried, soaked,
  as_served, as_packaged, unknown). Reference recipes are `cooked`; drinks `as_served`; IFCT raw entries `raw`.
- **Exact arithmetic.** `src/calculations/decimal.ts` (BigInt, 9 decimal places) and
  `src/calculations/nutrition-math.ts` do every scale, conversion and sum. Rounding happens only in `displayValue`.
- **Versioned facts.** Editing a value closes the old row (`valid_to`) and inserts a new one. Nothing is overwritten.
  A meal item logged from the database carries `source: { type: "food", id, version }` next to its snapshot.
- **Private by default.** A food with `owner_user_id` is visible only to that person. Reference foods
  (`owner_user_id IS NULL`) are visible to everyone and cannot be edited; people add their own version instead.
- **Database first, AI second.** `resolvePhrases` matches aliases in the database; only unmatched phrases go to the
  model, and each answer is stored as a `provisional` food for that person until they confirm it.

## Data dictionary

| Table | Purpose |
| --- | --- |
| `nutrition.food_sources` | `ifct2017`, `indb-ifct2017`, `nin-dgi2011`, `user`, `ai`, `label`, `recipe` with kind and licence |
| `nutrition.nutrients` | `energy_kcal`, `protein_g`, `carbohydrate_g`, `fat_g`, `fibre_g` (required); `sodium_mg`, `saturated_fat_g`, `sugars_g`, `alcohol_g` (optional) |
| `nutrition.foods` | identity: `canonical_name`, `food_group`, `state`, `edible_portion_basis`, `density_g_per_ml`, `owner_user_id`, `source_id`/`source_ref`, `status` (active, provisional, retired), `legacy_id` (old app ids such as `nin-rice`) |
| `nutrition.food_aliases` | every name someone might type; `alias_key` = `foodKey(alias)` (same rule as the browser); `language`, `alias_type`, `verified` |
| `nutrition.food_nutrient_facts` | `value_per_100`, `reference_basis` (per_100_g / per_100_ml), `original_value`/`original_unit`, `carbohydrate_basis` (available = IFCT convention), `method` (analysed, calculated_from_recipe, derived_from_energy, label, ai_estimate, user_entered), `quality_status` (verified, provisional, disputed), `valid_from`/`valid_to` |
| `nutrition.food_portions` | `label`, `unit_code`, `grams`, `preparation_state`, `measurement_method`, `confidence_status`, `retired_at` |

Quality of the seeded facts: INDB recipe values and IFCT analysed values are `verified`; the 52 NIN DGI 2011 entries
(energy per serving spread over INDB macro ratios, or sugar-only drinks) are `provisional`.

## API (signed-in person only; identity from the session cookie)

| Route | What |
| --- | --- |
| `GET /api/v1/foods/search?q=` | exact alias → prefix → contains → trigram similarity; own foods win ties |
| `GET /api/v1/foods/{id}` | one food by database id or legacy id, with facts, portions, aliases, provenance |
| `GET /api/v1/foods` | own foods, provisional first |
| `POST /api/v1/foods` | add a private food (`FoodInput`, decimal strings, five core nutrients required) |
| `PATCH /api/v1/foods/{id}` | `{ "confirm": true }` accepts an AI proposal; a `FoodInput` body edits and confirms |
| `DELETE /api/v1/foods/{id}` | retire an own food (hidden from search; still resolves by id) |
| `GET /api/v1/foods/nutrients` | nutrient dictionary and allowed states |
| `POST /api/foods/resolve` | phrases → database match or AI proposal saved as provisional |

Screen: **Nutrition → Find a food** (`src/components/nutrition/food-search.tsx`, `food-form.tsx`).

## Recipe engine (Engine Two)

A recipe is a list of food-database records with amounts, plus a yield. The calculator is pure (`src/calculations/recipe-math.ts`, `CALCULATION_VERSION = "recipe-1"`); the server module (`src/server/nutrition/recipes.ts`) only resolves foods the person can see and stores what the calculator returned.

Rules:

- Every ingredient is a food record; its **state** is copied from the food (dry dal, raw rice, oil), never typed. A cooked ingredient inside a cooked recipe is flagged `cooked_ingredient`.
- Provisional (unconfirmed AI) and retired foods cannot be used; confirm or replace first.
- Units: `g`, `ml` (needs the food's density or a per-100-ml basis, otherwise a 400) or one of the food's own portions. Grams are stored per ingredient.
- Totals are exact decimal sums of ingredient amounts. Per 100 g = total × 100 / final weight; per serving = total / serving count. Missing optional nutrients propagate to `incomplete`, never to 0.
- Final weight: measured / documented / estimated as entered. Without one the batch is Σ ingredient grams and flagged `final_weight_assumed`; yield confidence is `verified` only for a measured weight.
- Oil or fat is counted as fully retained (`fat_fully_retained`) unless `discardedFatG` is given: that much fat and 9 kcal/g are subtracted (`discarded_fat_applied`).
- Recipes are private. Every save is a new row in the same `family_id` with `version + 1`; the previous version is archived but stays readable, so logged meals never change. Archive hides every version from the list.
- Every save writes a `recipe_nutrition_snapshots` row with the ingredient lines, the **fact ids** used per nutrient, per-100 / per-serving / total values and warnings.
- Logging a serving (by count or by weighed grams) snapshots the values into the meal item with `source: { type: "recipe", id: <version row id>, version: <snapshot id> }`.

Tables (`nutrition` schema): `recipes`, `recipe_ingredients`, `recipe_yields`, `recipe_nutrition_snapshots`.

| Route | What |
| --- | --- |
| `POST /api/v1/recipes/calculate` | preview a `RecipeInput`; nothing written |
| `GET /api/v1/recipes` | own recipes, latest version of each family, newest first |
| `POST /api/v1/recipes` | save version 1 (published) with its snapshot |
| `GET /api/v1/recipes/{id}` | one version (archived versions still resolve) |
| `PATCH /api/v1/recipes/{id}` | full `RecipeInput` → next version; older versions archived |
| `DELETE /api/v1/recipes/{id}` | archive the whole family |

Screen: **Nutrition → Your recipes** (`src/components/nutrition/recipe-builder.tsx`): ingredient picker (database search, AI fallback saves a provisional food to confirm first), live preview, yield, save only after the preview is current, log a serving.

Reference foods are the 920 prepared dishes plus 539 IFCT 2017 foods (the composition table, minus L001–L003, which were already recorded). The book prints no energy for the 14 oils and fats, so those rows have no energy figure. A recipe can use any of these foods.
