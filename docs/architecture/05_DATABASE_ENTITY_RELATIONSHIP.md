# Entity relationship

The diagram uses short names. In Postgres the nutrition tables are `nutrition.foods`, not a table named `nutrition_foods`. The underscore is only so the diagram can draw the link.

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o| user_data : journal
  users ||--o{ password_resets : resets
  users ||--o| board_scores : score
  users ||--o{ board_reports : reports
  users ||--o{ ai_requests : usage
  users ||--o{ nutrition_foods : owns
  users ||--o{ nutrition_recipes : owns
  users ||--o{ nutrition_brands : owns
  nutrition_food_sources ||--o{ nutrition_foods : cites
  nutrition_foods ||--o{ nutrition_food_aliases : named
  nutrition_foods ||--o{ nutrition_food_nutrient_facts : facts
  nutrition_nutrients ||--o{ nutrition_food_nutrient_facts : measured
  nutrition_foods ||--o{ nutrition_food_portions : portions
  nutrition_recipes ||--o{ nutrition_recipe_ingredients : contains
  nutrition_foods ||--o{ nutrition_recipe_ingredients : used
  nutrition_recipes ||--o| nutrition_recipe_yields : yield
  nutrition_recipes ||--o{ nutrition_recipe_nutrition_snapshots : snapshots
  nutrition_brands ||--o{ nutrition_products : brand
  nutrition_products ||--o{ nutrition_product_barcodes : barcodes
  nutrition_products ||--o{ nutrition_product_label_versions : labels
  nutrition_product_label_versions ||--o{ nutrition_product_nutrient_facts : printed
```

## How to read it

`||--o{` means one parent, many children. `||--o|` means one parent, zero or one child. A person has many sessions and one journal.

`board_award` is a single row (`id` must be 1). It is not drawn as a child of `users` because `winner_user_id` is not declared as a foreign key in `db/schema.sql` lines 75–81.

`rate_windows` and `ops_alerts` have no foreign keys. They are operational, not part of a person's graph.

Legacy `foods` and `food_keys` are created (lines 37–58) and are not part of the live nutrition graph used by `src/server/nutrition/foods.ts`.

## Ownership in one paragraph

If `owner_user_id` is null, the row is reference data (a published food or a standard recipe). If it is set, the row belongs to that user and SQL must include that id. The session, not the browser, supplies the id (`getSessionUser` in `src/server/auth.ts`).
