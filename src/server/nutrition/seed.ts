import "server-only";
import { query } from "../db";
import { NUTRIENT_ROWS, SOURCES, type SeedRows, seedRows } from "./seed-rows";

/**
 * Loads the reference foods into the nutrition tables the first time they are needed. Every statement is
 * insert-if-absent, so running it twice, or two servers running it at once, cannot duplicate or overwrite anything.
 * A reference row that someone later corrects keeps its correction: the seed never updates existing rows.
 */

const g = globalThis as unknown as { baumbNutritionSeeded?: Promise<void> };

function column<T, K extends keyof T>(rows: readonly T[], key: K): T[K][] {
  return rows.map((row) => row[key]);
}

async function insertSources() {
  await query(
    `INSERT INTO nutrition.food_sources (id, name, publisher, edition, url, licence, kind)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
     ON CONFLICT (id) DO NOTHING`,
    [column(SOURCES, "id"), column(SOURCES, "name"), column(SOURCES, "publisher"), column(SOURCES, "edition"), column(SOURCES, "url"), column(SOURCES, "licence"), column(SOURCES, "kind")],
  );
  await query(
    `INSERT INTO nutrition.nutrients (code, name, unit, display_places, required, sort_order)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::int[], $5::boolean[], $6::int[])
     ON CONFLICT (code) DO NOTHING`,
    [column(NUTRIENT_ROWS, "code"), column(NUTRIENT_ROWS, "name"), column(NUTRIENT_ROWS, "unit"), column(NUTRIENT_ROWS, "display_places"), column(NUTRIENT_ROWS, "required"), column(NUTRIENT_ROWS, "sort_order")],
  );
}

async function insertFoods(rows: SeedRows) {
  const { foods, aliases, facts, portions } = rows;
  await query(
    `INSERT INTO nutrition.foods (legacy_id, canonical_name, food_group, state, source_id, source_ref, status, confirmed_at)
     SELECT r.legacy_id, r.canonical_name, r.food_group, r.state, r.source_id, r.source_ref, 'active', now()
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) AS r(legacy_id, canonical_name, food_group, state, source_id, source_ref)
     ON CONFLICT (legacy_id) DO NOTHING`,
    [column(foods, "legacy_id"), column(foods, "canonical_name"), column(foods, "food_group"), column(foods, "state"), column(foods, "source_id"), column(foods, "source_ref")],
  );
  await query(
    `INSERT INTO nutrition.food_aliases (food_id, alias, alias_key, language, alias_type, verified)
     SELECT f.id, r.alias, r.alias_key, r.language, r.alias_type, TRUE
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) AS r(legacy_id, alias, alias_key, language, alias_type)
     JOIN nutrition.foods f ON f.legacy_id = r.legacy_id
     ON CONFLICT (food_id, alias_key) DO NOTHING`,
    [column(aliases, "legacy_id"), column(aliases, "alias"), column(aliases, "alias_key"), column(aliases, "language"), column(aliases, "alias_type")],
  );
  await query(
    `INSERT INTO nutrition.food_nutrient_facts (food_id, nutrient_code, value_per_100, reference_basis, original_value, original_unit, carbohydrate_basis, method, quality_status, source_id, source_ref)
     SELECT f.id, r.nutrient_code, r.value_per_100::numeric, 'per_100_g', r.value_per_100::numeric, r.original_unit, r.carbohydrate_basis, r.method, r.quality_status, r.source_id, r.source_ref
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[]) AS r(legacy_id, nutrient_code, value_per_100, original_unit, carbohydrate_basis, method, quality_status, source_id, source_ref)
     JOIN nutrition.foods f ON f.legacy_id = r.legacy_id
     ON CONFLICT (food_id, nutrient_code) WHERE valid_to IS NULL DO NOTHING`,
    [column(facts, "legacy_id"), column(facts, "nutrient_code"), column(facts, "value_per_100"), column(facts, "original_unit"), column(facts, "carbohydrate_basis"), column(facts, "method"), column(facts, "quality_status"), column(facts, "source_id"), column(facts, "source_ref")],
  );
  await query(
    `INSERT INTO nutrition.food_portions (food_id, label, unit_code, grams, preparation_state, measurement_method, confidence_status, sort_order, source_id)
     SELECT f.id, r.label, r.unit_code, r.grams::numeric, r.preparation_state, r.measurement_method, r.confidence_status, r.sort_order, r.source_id
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::int[], $9::text[]) AS r(legacy_id, label, unit_code, grams, preparation_state, measurement_method, confidence_status, sort_order, source_id)
     JOIN nutrition.foods f ON f.legacy_id = r.legacy_id
     ON CONFLICT (food_id, lower(label)) WHERE retired_at IS NULL DO NOTHING`,
    [column(portions, "legacy_id"), column(portions, "label"), column(portions, "unit_code"), column(portions, "grams"), column(portions, "preparation_state"), column(portions, "measurement_method"), column(portions, "confidence_status"), column(portions, "sort_order"), column(portions, "source_id")],
  );
}

async function seedIfNeeded(): Promise<void> {
  await insertSources();
  const rows = seedRows();
  const [{ count }] = await query<{ count: string }>(`SELECT count(*)::text AS count FROM nutrition.foods WHERE legacy_id IS NOT NULL AND owner_user_id IS NULL`);
  const [{ facts }] = await query<{ facts: string }>(`SELECT count(*)::text AS facts FROM nutrition.food_nutrient_facts x JOIN nutrition.foods f ON f.id = x.food_id WHERE f.legacy_id IS NOT NULL AND x.valid_to IS NULL`);
  if (Number(count) >= rows.foods.length && Number(facts) >= rows.facts.length) return;
  const started = Date.now();
  await insertFoods(rows);
  console.info(`[nutrition] reference foods loaded: ${rows.foods.length} foods, ${rows.aliases.length} aliases, ${rows.facts.length} facts, ${rows.portions.length} portions in ${Date.now() - started} ms`);
}

/** Resolves once the reference data is present. Cheap after the first call in a process. */
export function ensureReferenceFoods(): Promise<void> {
  g.baumbNutritionSeeded ??= seedIfNeeded().catch((err) => {
    g.baumbNutritionSeeded = undefined;
    throw err;
  });
  return g.baumbNutritionSeeded;
}
