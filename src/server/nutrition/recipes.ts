import "server-only";
import { randomUUID } from "node:crypto";
import { Decimal } from "@/calculations/decimal";
import type { NutrientAmounts, NutrientCode } from "@/calculations/nutrition-math";
import { type IngredientInput, type IngredientUnit, type RecipeCalculation, RecipeInputError, type RecipeWarning, calculateRecipe } from "@/calculations/recipe-math";
import { FOOD_STATES, type FoodRecord, type FoodState } from "@/lib/food-db";
import { MAX_RECIPE_INGREDIENTS, type RecipeIngredientInput, type RecipeIngredientRecord, type RecipeInput, type RecipeNutrition, type RecipeRecord, type RecipeYieldInput, type YieldMethod } from "@/lib/recipe-db";
import { query } from "../db";
import { HttpError } from "../http";
import { getFoods } from "./foods";

/**
 * Engine Two: recipes built from Food Database records. Private to the person who made them. Every save stores a
 * calculation snapshot with the exact fact ids used; every edit is a new version, and old versions stay readable.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const YIELD_METHODS: readonly YieldMethod[] = ["measured", "documented", "estimated"];

/* ───────────── Input ───────────── */

export interface CleanRecipeInput {
  name: string;
  description: string | null;
  cuisine: string | null;
  preparationMethod: FoodState;
  ingredients: (Required<Pick<RecipeIngredientInput, "foodId" | "quantity" | "unit">> & { portionId: string | null; optional: boolean; note: string | null })[];
  yield: RecipeYieldInput & { notes: string | null };
}

function decimalOrNull(value: unknown, what: string): string | null {
  if (value == null || value === "") return null;
  const parsed = Decimal.parse(typeof value === "number" ? value : String(value).trim());
  if (!parsed) throw new HttpError(400, `${what} is not a number.`);
  return parsed.toString();
}

export function cleanRecipeInput(raw: unknown): CleanRecipeInput {
  const d = (raw ?? {}) as Partial<RecipeInput>;
  const name = text(d.name, 160);
  if (!name) throw new HttpError(400, "Give the recipe a name.");
  const preparationMethod = d.preparationMethod as FoodState | undefined;
  if (!preparationMethod || !FOOD_STATES.includes(preparationMethod)) throw new HttpError(400, "Choose how the recipe is prepared (boiled, fried, raw…).");

  const list = Array.isArray(d.ingredients) ? d.ingredients : [];
  if (!list.length) throw new HttpError(400, "Add at least one ingredient.");
  if (list.length > MAX_RECIPE_INGREDIENTS) throw new HttpError(400, `A recipe can have up to ${MAX_RECIPE_INGREDIENTS} ingredients.`);
  const ingredients = list.map((item, index) => {
    const i = (item ?? {}) as Partial<RecipeIngredientInput>;
    if (typeof i.foodId !== "string" || !UUID.test(i.foodId)) throw new HttpError(400, `Ingredient ${index + 1} must be a food from the database.`);
    const unit = i.unit as IngredientUnit;
    if (!["g", "ml", "portion"].includes(unit)) throw new HttpError(400, `Ingredient ${index + 1}: unit must be g, ml or a portion.`);
    const quantity = decimalOrNull(i.quantity, `Quantity of ingredient ${index + 1}`);
    if (!quantity || Decimal.from(quantity).compare(0) <= 0) throw new HttpError(400, `Quantity of ingredient ${index + 1} must be above zero.`);
    const portionId = typeof i.portionId === "string" && UUID.test(i.portionId) ? i.portionId : null;
    if (unit === "portion" && !portionId) throw new HttpError(400, `Ingredient ${index + 1}: choose which portion.`);
    return { foodId: i.foodId, quantity, unit, portionId, optional: i.optional === true, note: text(i.note, 200) || null };
  });

  const y = (d.yield ?? {}) as Partial<RecipeYieldInput>;
  const yieldMethod = y.yieldMethod == null ? null : (y.yieldMethod as YieldMethod);
  if (yieldMethod != null && !YIELD_METHODS.includes(yieldMethod)) throw new HttpError(400, "Yield method must be measured, documented or estimated.");
  return {
    name,
    description: text(d.description, 1000) || null,
    cuisine: text(d.cuisine, 60) || null,
    preparationMethod,
    ingredients,
    yield: {
      finalCookedWeightG: decimalOrNull(y.finalCookedWeightG, "Final cooked weight"),
      servingCount: decimalOrNull(y.servingCount, "Number of servings"),
      discardedFatG: decimalOrNull(y.discardedFatG, "Discarded fat"),
      yieldMethod,
      notes: text(y.notes, 500) || null,
    },
  };
}

/* ───────────── Resolution + calculation ───────────── */

interface Resolved {
  inputs: IngredientInput[];
  foods: Map<string, FoodRecord>;
  calculation: RecipeCalculation;
}

/** Step 1–6 of the guide: every ingredient must be a food this person can see; then the pure calculator runs. */
async function resolveAndCalculate(userId: string, input: CleanRecipeInput, keys: string[] = []): Promise<Resolved> {
  const foods = await getFoods(
    userId,
    input.ingredients.map((i) => i.foodId),
  );
  const inputs: IngredientInput[] = input.ingredients.map((ing, index) => {
    const food = foods.get(ing.foodId);
    if (!food) throw new HttpError(400, `Ingredient ${index + 1} isn't a food you can use (it may have been removed).`);
    if (food.status === "retired") throw new HttpError(400, `${food.name} was removed from your foods. Pick a replacement for it.`);
    if (food.status === "provisional") throw new HttpError(400, `${food.name} is still waiting for your confirmation. Confirm its values before using it in a recipe.`);
    const portion = ing.portionId ? food.portions.find((p) => p.id === ing.portionId) : null;
    if (ing.unit === "portion" && !portion) throw new HttpError(400, `${food.name}: that portion isn't available any more. Pick another or enter grams.`);
    const factIds: Partial<Record<NutrientCode, string>> = {};
    for (const fact of food.facts) factIds[fact.code] = fact.id;
    return {
      key: keys[index] ?? `i${index + 1}`,
      foodId: food.id,
      foodName: food.name,
      state: food.state,
      quantity: ing.quantity,
      unit: ing.unit,
      portion: portion ? { id: portion.id, label: portion.label, grams: portion.grams } : null,
      basis: food.basis,
      densityGPerMl: food.densityGPerMl,
      per100: food.per100,
      factIds,
      provisional: food.quality !== "verified",
      optional: ing.optional,
    };
  });
  try {
    const calculation = calculateRecipe(inputs, input.yield, input.preparationMethod);
    return { inputs, foods, calculation };
  } catch (err) {
    if (err instanceof RecipeInputError) throw new HttpError(400, err.message);
    throw err;
  }
}

function nutritionFrom(c: RecipeCalculation, snapshotId: string | null, calculatedAt: string): RecipeNutrition {
  return {
    snapshotId,
    calculationVersion: c.calculationVersion,
    finalWeightG: c.finalWeightG,
    yieldMethod: c.yieldMethod,
    servingCount: c.servingCount,
    averageServingWeightG: c.averageServingWeightG,
    totals: c.totals,
    per100g: c.per100g,
    perServing: c.perServing,
    warnings: c.warnings,
    calculatedAt,
  };
}

/** The builder's live preview: nothing is written. */
export async function previewRecipe(userId: string, raw: unknown): Promise<{ input: CleanRecipeInput; nutrition: RecipeNutrition; ingredients: RecipeIngredientRecord[] }> {
  const input = cleanRecipeInput(raw);
  const { calculation, foods } = await resolveAndCalculate(userId, input);
  const ingredients = calculation.ingredients.map((line, index) => {
    const food = foods.get(line.foodId)!;
    return lineRecord(line.key, line, input.ingredients[index], food);
  });
  return { input, nutrition: nutritionFrom(calculation, null, new Date().toISOString()), ingredients };
}

function lineRecord(id: string, line: RecipeCalculation["ingredients"][number], ing: CleanRecipeInput["ingredients"][number], food: FoodRecord | null): RecipeIngredientRecord {
  return {
    id,
    foodId: line.foodId,
    foodName: line.foodName,
    state: line.state,
    quantity: line.quantity,
    unit: line.unit,
    portion: line.portion,
    grams: line.grams,
    optional: ing.optional,
    note: ing.note,
    food: food ? { owner: food.owner, status: food.status } : null,
  };
}

/* ───────────── Rows ───────────── */

interface RecipeRow {
  id: string;
  family_id: string;
  version: number;
  owner_user_id: string | null;
  name: string;
  description: string | null;
  cuisine: string | null;
  preparation_method: FoodState;
  status: RecipeRecord["status"];
  created_at: string;
  updated_at: string;
  ingredients:
    | {
        id: string;
        food_id: string;
        food_name: string;
        food_owner: string | null;
        food_status: string;
        quantity: string;
        unit: IngredientUnit;
        portion_id: string | null;
        portion_label: string | null;
        portion_grams: string | null;
        converted_grams: string | null;
        ingredient_state: string;
        optional: boolean;
        note: string | null;
      }[]
    | null;
  yield: {
    final_cooked_weight_g: string | null;
    serving_count: string | null;
    average_serving_weight_g: string | null;
    discarded_fat_g: string | null;
    yield_method: string;
    yield_confidence: "verified" | "provisional";
    notes: string | null;
  } | null;
  snapshot: {
    id: string;
    calculation_version: string;
    final_weight_g: string;
    yield_method: string;
    serving_count: string | null;
    total_nutrients: NutrientAmounts;
    per_100g_nutrients: NutrientAmounts;
    per_serving_nutrients: NutrientAmounts | null;
    warnings: RecipeWarning[];
    calculated_at: string;
    ingredient_snapshot: { key: string; foodId: string; factIds: Record<string, string> }[];
  } | null;
}

const RECIPE_SELECT = `
  SELECT r.id, r.family_id, r.version, r.owner_user_id, r.name, r.description, r.cuisine, r.preparation_method, r.status, r.created_at, r.updated_at,
         (SELECT json_agg(json_build_object('id', i.id, 'food_id', i.food_id, 'food_name', f.canonical_name, 'food_owner', f.owner_user_id, 'food_status', f.status,
                                            'quantity', i.quantity::text, 'unit', i.unit, 'portion_id', i.portion_id, 'portion_label', p.label, 'portion_grams', p.grams::text,
                                            'converted_grams', i.converted_grams::text, 'ingredient_state', i.ingredient_state, 'optional', i.optional, 'note', i.note) ORDER BY i.sequence_number)
            FROM nutrition.recipe_ingredients i
            JOIN nutrition.foods f ON f.id = i.food_id
            LEFT JOIN nutrition.food_portions p ON p.id = i.portion_id
           WHERE i.recipe_id = r.id) AS ingredients,
         (SELECT json_build_object('final_cooked_weight_g', y.final_cooked_weight_g::text, 'serving_count', y.serving_count::text, 'average_serving_weight_g', y.average_serving_weight_g::text,
                                   'discarded_fat_g', y.discarded_fat_g::text, 'yield_method', y.yield_method, 'yield_confidence', y.yield_confidence, 'notes', y.notes)
            FROM nutrition.recipe_yields y WHERE y.recipe_id = r.id) AS yield,
         (SELECT json_build_object('id', s.id, 'calculation_version', s.calculation_version, 'final_weight_g', s.final_weight_g::text, 'yield_method', s.yield_method, 'serving_count', s.serving_count::text,
                                   'total_nutrients', s.total_nutrients, 'per_100g_nutrients', s.per_100g_nutrients, 'per_serving_nutrients', s.per_serving_nutrients,
                                   'warnings', s.warnings, 'calculated_at', s.calculated_at, 'ingredient_snapshot', s.ingredient_snapshot)
            FROM nutrition.recipe_nutrition_snapshots s WHERE s.recipe_id = r.id ORDER BY s.calculated_at DESC LIMIT 1) AS snapshot
    FROM nutrition.recipes r`;

const dec = (v: string | null | undefined) => (v == null ? null : Decimal.from(v).toString());

function toRecord(row: RecipeRow, userId: string): RecipeRecord {
  const s = row.snapshot;
  if (!s || !row.yield) throw new HttpError(500, "Recipe is missing its calculation.");
  return {
    id: row.id,
    familyId: row.family_id,
    version: row.version,
    owner: row.owner_user_id === userId ? "mine" : "shared",
    name: row.name,
    description: row.description,
    cuisine: row.cuisine,
    preparationMethod: row.preparation_method,
    status: row.status,
    ingredients: (row.ingredients ?? []).map((i) => ({
      id: i.id,
      foodId: i.food_id,
      foodName: i.food_name,
      state: i.ingredient_state,
      quantity: Decimal.from(i.quantity).toString(),
      unit: i.unit,
      portion: i.portion_id && i.portion_label && i.portion_grams ? { id: i.portion_id, label: i.portion_label, grams: Decimal.from(i.portion_grams).toString() } : null,
      grams: dec(i.converted_grams),
      optional: i.optional,
      note: i.note,
      food: { owner: i.food_owner ? "mine" : "shared", status: i.food_status },
    })),
    yield: {
      finalCookedWeightG: dec(row.yield.final_cooked_weight_g),
      servingCount: dec(row.yield.serving_count),
      discardedFatG: dec(row.yield.discarded_fat_g),
      yieldMethod: row.yield.yield_method === "assumed_no_change" ? null : (row.yield.yield_method as YieldMethod),
      notes: row.yield.notes,
      averageServingWeightG: dec(row.yield.average_serving_weight_g),
      yieldConfidence: row.yield.yield_confidence,
    },
    nutrition: {
      snapshotId: s.id,
      calculationVersion: s.calculation_version,
      finalWeightG: Decimal.from(s.final_weight_g).toString(),
      yieldMethod: s.yield_method as RecipeNutrition["yieldMethod"],
      servingCount: dec(s.serving_count),
      averageServingWeightG: dec(row.yield.average_serving_weight_g),
      totals: s.total_nutrients,
      per100g: s.per_100g_nutrients,
      perServing: s.per_serving_nutrients,
      warnings: s.warnings ?? [],
      calculatedAt: new Date(s.calculated_at).toISOString(),
    },
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/** Shared (standard) recipes are visible when published; own recipes in any status. */
const VISIBLE = `((r.owner_user_id IS NULL AND r.status = 'published') OR r.owner_user_id = $1)`;

/* ───────────── Reads ───────────── */

export async function getRecipe(userId: string, id: string): Promise<RecipeRecord | null> {
  if (!UUID.test(id)) return null;
  const rows = await query<RecipeRow>(`${RECIPE_SELECT} WHERE r.id = $2::uuid AND ${VISIBLE}`, [userId, id]);
  return rows[0] ? toRecord(rows[0], userId) : null;
}

/** The latest version of each of the person's recipe families that isn't archived, newest first. */
export async function listMyRecipes(userId: string): Promise<RecipeRecord[]> {
  const rows = await query<RecipeRow>(
    `${RECIPE_SELECT}
     WHERE r.owner_user_id = $1 AND r.status <> 'archived'
       AND r.version = (SELECT max(v.version) FROM nutrition.recipes v WHERE v.family_id = r.family_id AND v.status <> 'archived')
     ORDER BY r.updated_at DESC LIMIT 200`,
    [userId],
  );
  return rows.map((row) => toRecord(row, userId));
}

/* ───────────── Writes ───────────── */

async function insertVersion(userId: string, familyId: string, version: number, input: CleanRecipeInput, resolved: Resolved): Promise<string> {
  const id = randomUUID();
  const c = resolved.calculation;
  await query(
    `INSERT INTO nutrition.recipes (id, family_id, version, owner_user_id, name, description, cuisine, recipe_type, preparation_method, status)
     VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6, $7, 'user', $8, 'published')`,
    [id, familyId, version, userId, input.name, input.description, input.cuisine, input.preparationMethod],
  );
  const lines = c.ingredients;
  await query(
    `INSERT INTO nutrition.recipe_ingredients (recipe_id, food_id, quantity, unit, portion_id, converted_grams, ingredient_state, sequence_number, optional, note)
     SELECT $1::uuid, r.food_id::uuid, r.quantity::numeric, r.unit, r.portion_id::uuid, r.converted_grams::numeric, r.state, r.ord - 1, r.optional, r.note
       FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::boolean[], $9::text[]) WITH ORDINALITY AS r(food_id, quantity, unit, portion_id, converted_grams, state, optional, note, ord)`,
    [
      id,
      lines.map((l) => l.foodId),
      lines.map((l) => l.quantity),
      lines.map((l) => l.unit),
      lines.map((l) => l.portion?.id ?? null),
      lines.map((l) => l.grams),
      lines.map((l) => l.state),
      lines.map((l) => l.optional),
      input.ingredients.map((i) => i.note),
    ],
  );
  await query(
    `INSERT INTO nutrition.recipe_yields (recipe_id, final_cooked_weight_g, serving_count, average_serving_weight_g, discarded_fat_g, yield_method, yield_confidence, notes)
     VALUES ($1::uuid, $2::numeric, $3::numeric, $4::numeric, $5::numeric, $6, $7, $8)`,
    [id, input.yield.finalCookedWeightG, c.servingCount, c.averageServingWeightG, input.yield.discardedFatG, c.yieldMethod, c.yieldMethod === "measured" ? "verified" : "provisional", input.yield.notes],
  );
  const ingredientSnapshot = lines.map((l) => ({
    key: l.key,
    foodId: l.foodId,
    foodName: l.foodName,
    state: l.state,
    quantity: l.quantity,
    unit: l.unit,
    portion: l.portion,
    basisAmount: l.basisAmount,
    basis: l.basis,
    grams: l.grams,
    per100: resolved.foods.get(l.foodId)?.per100 ?? {},
    factIds: l.factIds,
    foodUpdatedAt: resolved.foods.get(l.foodId)?.updatedAt ?? null,
    nutrients: l.nutrients,
  }));
  await query(
    `INSERT INTO nutrition.recipe_nutrition_snapshots (recipe_id, recipe_version, calculation_version, ingredient_snapshot, final_weight_g, yield_method, serving_count, total_nutrients, per_100g_nutrients, per_serving_nutrients, incomplete, warnings)
     VALUES ($1::uuid, $2, $3, $4::jsonb, $5::numeric, $6, $7::numeric, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb)`,
    [id, version, c.calculationVersion, JSON.stringify(ingredientSnapshot), c.finalWeightG, c.yieldMethod, c.servingCount, JSON.stringify(c.totals), JSON.stringify(c.per100g), c.perServing ? JSON.stringify(c.perServing) : null, JSON.stringify(c.totals.incomplete), JSON.stringify(c.warnings)],
  );
  return id;
}

/** Saves a recipe the person has reviewed in the builder: version 1, published, with its snapshot. */
export async function createRecipe(userId: string, raw: unknown): Promise<RecipeRecord> {
  const input = cleanRecipeInput(raw);
  const resolved = await resolveAndCalculate(userId, input);
  const id = await insertVersion(userId, randomUUID(), 1, input, resolved);
  const recipe = await getRecipe(userId, id);
  if (!recipe) throw new HttpError(500, "The recipe was not saved.");
  return recipe;
}

async function ownedRecipe(userId: string, id: string): Promise<RecipeRecord> {
  const recipe = await getRecipe(userId, id);
  if (!recipe) throw new HttpError(404, "That recipe doesn't exist.");
  if (recipe.owner !== "mine") throw new HttpError(403, "Standard recipes can't be edited. Save your own version instead.");
  return recipe;
}

/** Any change is a new version in the same family; the old version is archived but still resolves for logged meals. */
export async function updateRecipe(userId: string, id: string, raw: unknown): Promise<RecipeRecord> {
  const current = await ownedRecipe(userId, id);
  const input = cleanRecipeInput(raw);
  const resolved = await resolveAndCalculate(userId, input);
  const [{ next }] = await query<{ next: number }>(`SELECT max(version) + 1 AS next FROM nutrition.recipes WHERE family_id = $1::uuid`, [current.familyId]);
  const newId = await insertVersion(userId, current.familyId, Number(next), input, resolved);
  await query(`UPDATE nutrition.recipes SET status = 'archived', updated_at = now() WHERE family_id = $1::uuid AND id <> $2::uuid AND owner_user_id = $3::uuid`, [current.familyId, newId, userId]);
  const recipe = await getRecipe(userId, newId);
  if (!recipe) throw new HttpError(500, "The recipe was not saved.");
  return recipe;
}

/** Hides every version of the recipe from the list. Logged meals keep their snapshot and the versions stay readable. */
export async function archiveRecipe(userId: string, id: string): Promise<void> {
  const current = await ownedRecipe(userId, id);
  await query(`UPDATE nutrition.recipes SET status = 'archived', updated_at = now() WHERE family_id = $1::uuid AND owner_user_id = $2::uuid`, [current.familyId, userId]);
}