import type { DecimalString } from "@/calculations/decimal";
import type { NutrientAmounts } from "@/calculations/nutrition-math";
import type { IngredientUnit, RecipeWarning } from "@/calculations/recipe-math";
import type { FoodState } from "./food-db";

/** Recipes as the app sees them. One RecipeRecord is one version; editing creates the next version in the same family. */

export type YieldMethod = "measured" | "documented" | "estimated";

export interface RecipeIngredientInput {
  foodId: string;
  quantity: DecimalString;
  unit: IngredientUnit;
  portionId?: string | null;
  optional?: boolean;
  note?: string | null;
}

export interface RecipeYieldInput {
  /** Measured weight of the finished batch in grams; null when not weighed. */
  finalCookedWeightG: DecimalString | null;
  servingCount: DecimalString | null;
  /** Oil or fat drained or left in the pan, grams. */
  discardedFatG: DecimalString | null;
  yieldMethod: YieldMethod | null;
  notes?: string | null;
}

export interface RecipeInput {
  name: string;
  description?: string | null;
  cuisine?: string | null;
  preparationMethod: FoodState;
  ingredients: RecipeIngredientInput[];
  yield: RecipeYieldInput;
}

export interface RecipeIngredientRecord {
  id: string;
  foodId: string;
  foodName: string;
  /** The food record's state (dry, raw, boiled…). */
  state: FoodState | string;
  quantity: DecimalString;
  unit: IngredientUnit;
  portion: { id: string; label: string; grams: DecimalString } | null;
  grams: DecimalString | null;
  optional: boolean;
  note: string | null;
  /** How the food is held: yours or shared, and whether it is still active. */
  food: { owner: "mine" | "shared"; status: string } | null;
}

export interface RecipeNutrition {
  snapshotId: string | null;
  calculationVersion: string;
  finalWeightG: DecimalString;
  yieldMethod: YieldMethod | "assumed_no_change";
  servingCount: DecimalString | null;
  averageServingWeightG: DecimalString | null;
  totals: NutrientAmounts;
  per100g: NutrientAmounts;
  perServing: NutrientAmounts | null;
  warnings: RecipeWarning[];
  calculatedAt: string;
}

export interface RecipeRecord {
  id: string;
  familyId: string;
  version: number;
  owner: "mine" | "shared";
  name: string;
  description: string | null;
  cuisine: string | null;
  preparationMethod: FoodState;
  status: "draft" | "published" | "archived";
  ingredients: RecipeIngredientRecord[];
  yield: RecipeYieldInput & { averageServingWeightG: DecimalString | null; yieldConfidence: "verified" | "provisional" };
  nutrition: RecipeNutrition;
  createdAt: string;
  updatedAt: string;
}

export const MAX_RECIPE_INGREDIENTS = 40;
