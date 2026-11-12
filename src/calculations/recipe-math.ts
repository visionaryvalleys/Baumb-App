import { Decimal, type DecimalString } from "./decimal";
import { NUTRIENT_BY_CODE, NUTRIENT_CODES, type NutrientAmounts, type NutrientCode, type NutrientValues, type ReferenceBasis, amountsFor, millilitresToGrams, portionGrams, sumAmounts } from "./nutrition-math";

/**
 * Recipe calculation (guide §5.3), pure and deterministic. Same inputs + same CALCULATION_VERSION = same output.
 *
 *   ingredient(i, n)  = amount(i) / 100 × per100(i, n)      amount in the food's own basis (g or ml)
 *   batch(n)          = Σ ingredient(i, n)                    exact, no rounding
 *   per100(n)         = batch(n) / final_weight × 100         final weight measured, or assumed = Σ grams (flagged)
 *   per_serving(n)    = batch(n) / serving_count
 *
 * Nothing is inferred: a missing nutrient stays missing, an unknown final weight is a visible assumption, and
 * oil is counted as fully retained unless the person says how much fat was discarded.
 */

export const CALCULATION_VERSION = "recipe-1";

export type IngredientUnit = "g" | "ml" | "portion";

export interface IngredientInput {
  /** Stable key for messages and the snapshot (ingredient row id or a client key). */
  key: string;
  foodId: string;
  foodName: string;
  /** The state of the food record used. Dry rice and boiled rice are different records. */
  state: string;
  quantity: DecimalString;
  unit: IngredientUnit;
  /** Required when unit is "portion". */
  portion?: { id: string; label: string; grams: DecimalString } | null;
  basis: ReferenceBasis;
  densityGPerMl: DecimalString | null;
  per100: NutrientValues;
  /** Fact ids per nutrient, kept in the snapshot so an old meal can be traced to the exact values it used. */
  factIds?: Partial<Record<NutrientCode, string>>;
  /** True when any required fact is not "verified". */
  provisional?: boolean;
  optional?: boolean;
}

export interface YieldInput {
  /** Measured weight of the finished batch. Null = not measured. */
  finalCookedWeightG: DecimalString | null;
  servingCount: DecimalString | null;
  /** Fat (oil, ghee) drained or left in the pan after cooking, in grams. Null = nothing discarded / not known. */
  discardedFatG: DecimalString | null;
  yieldMethod: "measured" | "documented" | "estimated" | null;
}

export interface IngredientLine {
  key: string;
  foodId: string;
  foodName: string;
  state: string;
  quantity: DecimalString;
  unit: IngredientUnit;
  portion: { id: string; label: string; grams: DecimalString } | null;
  /** Amount in the food's basis used for the nutrient maths (g for per_100_g, ml for per_100_ml). */
  basisAmount: DecimalString;
  basis: ReferenceBasis;
  /** Mass contributed to the batch. Null when a millilitre food has no density. */
  grams: DecimalString | null;
  nutrients: NutrientAmounts;
  factIds: Partial<Record<NutrientCode, string>>;
  optional: boolean;
}

export interface RecipeWarning {
  code: "final_weight_assumed" | "fat_fully_retained" | "cooked_ingredient" | "provisional_values" | "missing_nutrients" | "density_unknown" | "discarded_fat_applied";
  message: string;
  ingredientKey?: string;
}

export interface RecipeCalculation {
  calculationVersion: typeof CALCULATION_VERSION;
  ingredients: IngredientLine[];
  /** Σ grams of ingredients whose mass is known. */
  ingredientWeightG: DecimalString;
  finalWeightG: DecimalString;
  yieldMethod: "measured" | "documented" | "estimated" | "assumed_no_change";
  servingCount: DecimalString | null;
  averageServingWeightG: DecimalString | null;
  totals: NutrientAmounts;
  per100g: NutrientAmounts;
  perServing: NutrientAmounts | null;
  warnings: RecipeWarning[];
}

export class RecipeInputError extends Error {
  constructor(
    message: string,
    public ingredientKey?: string,
  ) {
    super(message);
  }
}

const FAT_WORDS = /\b(oil|ghee|butter|vanaspati|dalda|lard|tallow|margarine)\b/i;

const positive = (value: DecimalString | null | undefined, what: string, key?: string): Decimal => {
  const parsed = value == null ? null : Decimal.parse(value);
  if (!parsed || parsed.compare(0) <= 0) throw new RecipeInputError(`${what} must be a number above zero.`, key);
  return parsed;
};

/** One ingredient: its amount in the food's basis, its mass, and its exact nutrient contribution. */
export function ingredientLine(input: IngredientInput): IngredientLine {
  const quantity = positive(input.quantity, `Quantity of ${input.foodName}`, input.key);
  let grams: Decimal | null = null;
  let millilitres: Decimal | null = null;

  if (input.unit === "g") grams = quantity;
  else if (input.unit === "ml") millilitres = quantity;
  else {
    if (!input.portion) throw new RecipeInputError(`Choose a portion for ${input.foodName}.`, input.key);
    grams = Decimal.from(portionGrams(quantity, positive(input.portion.grams, `Portion weight of ${input.foodName}`, input.key)));
  }

  const density = input.densityGPerMl ? Decimal.parse(input.densityGPerMl) : null;
  if (grams == null && millilitres != null && density) grams = Decimal.from(millilitresToGrams(millilitres, density));
  if (millilitres == null && grams != null && density) millilitres = grams.div(density);

  let basisAmount: Decimal;
  if (input.basis === "per_100_g") {
    if (grams == null) throw new RecipeInputError(`${input.foodName} is stored per 100 g and its density isn't known. Enter it in grams or as a portion.`, input.key);
    basisAmount = grams;
  } else {
    if (millilitres == null) throw new RecipeInputError(`${input.foodName} is stored per 100 ml and its density isn't known. Enter it in millilitres.`, input.key);
    basisAmount = millilitres;
  }

  return {
    key: input.key,
    foodId: input.foodId,
    foodName: input.foodName,
    state: input.state,
    quantity: quantity.toString(),
    unit: input.unit,
    portion: input.portion ?? null,
    basisAmount: basisAmount.toString(),
    basis: input.basis,
    grams: grams ? grams.toString() : null,
    nutrients: amountsFor(input.per100, basisAmount),
    factIds: input.factIds ?? {},
    optional: input.optional ?? false,
  };
}

export function calculateRecipe(ingredients: readonly IngredientInput[], yieldInput: YieldInput, preparation: string = "cooked"): RecipeCalculation {
  if (!ingredients.length) throw new RecipeInputError("Add at least one ingredient.");
  const lines = ingredients.map(ingredientLine);
  const warnings: RecipeWarning[] = [];

  const known = lines.filter((l) => l.grams != null);
  const ingredientWeight = known.reduce((sum, l) => sum.add(l.grams!), Decimal.ZERO);
  for (const line of lines) {
    if (line.grams == null) warnings.push({ code: "density_unknown", ingredientKey: line.key, message: `${line.foodName} is measured in millilitres and its weight isn't known, so it is not counted in the batch weight.` });
  }

  let totals = sumAmounts(lines.map((l) => l.nutrients));

  // Step 5: discarded fat (oil left in the pan or drained). Subtracted from fat and from energy at 9 kcal/g.
  if (yieldInput.discardedFatG != null && yieldInput.discardedFatG !== "") {
    const discarded = Decimal.parse(yieldInput.discardedFatG);
    if (!discarded || discarded.isNegative()) throw new RecipeInputError("Discarded fat must be zero or more grams.");
    if (!discarded.isZero()) {
      const fat = totals.values.fat_g != null ? Decimal.from(totals.values.fat_g) : null;
      if (!fat) throw new RecipeInputError("Discarded fat can't be applied because the recipe's fat total isn't known.");
      if (discarded.compare(fat) > 0) throw new RecipeInputError(`Discarded fat (${discarded.toString()} g) is more than the fat in the ingredients (${fat.toFixed(1)} g).`);
      const values = { ...totals.values, fat_g: fat.sub(discarded).toString() };
      if (totals.values.energy_kcal != null) values.energy_kcal = Decimal.from(totals.values.energy_kcal).sub(discarded.mul(9)).toString();
      if (totals.values.saturated_fat_g != null) delete values.saturated_fat_g; // its share of the discarded fat is unknown
      totals = { values, incomplete: totals.incomplete };
      warnings.push({ code: "discarded_fat_applied", message: `${discarded.toString()} g of fat was removed from the totals (and ${discarded.mul(9).toString()} kcal), as you entered.` });
    }
  } else if (lines.some((l) => FAT_WORDS.test(l.foodName))) {
    warnings.push({ code: "fat_fully_retained", message: "Oil or fat is counted as fully retained in the dish. If some was drained or left in the pan, enter how much." });
  }

  // Final weight: measured, or assumed equal to the ingredients (water added or lost is then not reflected).
  let finalWeight: Decimal;
  let yieldMethod: RecipeCalculation["yieldMethod"];
  if (yieldInput.finalCookedWeightG != null && yieldInput.finalCookedWeightG !== "") {
    finalWeight = positive(yieldInput.finalCookedWeightG, "Final cooked weight");
    yieldMethod = yieldInput.yieldMethod ?? "measured";
  } else {
    if (known.length !== lines.length || ingredientWeight.isZero()) throw new RecipeInputError("Enter the final cooked weight: some ingredients have no known weight.");
    finalWeight = ingredientWeight;
    yieldMethod = "assumed_no_change";
    warnings.push({ code: "final_weight_assumed", message: `Final weight not measured: assumed equal to the ingredients, ${ingredientWeight.round(1).toString()} g. Water added or lost while cooking is not reflected in the per-100 g values.` });
  }

  const per100 = scaleTotals(totals, (v) => v.mul(100).div(finalWeight)); // multiply first: no digits lost before the division

  let servingCount: Decimal | null = null;
  let perServing: NutrientAmounts | null = null;
  if (yieldInput.servingCount != null && yieldInput.servingCount !== "") {
    servingCount = positive(yieldInput.servingCount, "Number of servings");
    perServing = scaleTotals(totals, (v) => v.div(servingCount!));
  }

  for (const line of lines) {
    if (preparation !== "raw" && ["cooked", "boiled", "steamed", "fried", "roasted", "baked", "as_served"].includes(line.state)) {
      warnings.push({ code: "cooked_ingredient", ingredientKey: line.key, message: `${line.foodName} uses values for the food ${line.state.replace("_", " ")}. Make sure ${line.quantity} ${line.unit === "portion" ? line.portion?.label : line.unit} is the amount in that state.` });
    }
  }
  if (ingredients.some((i) => i.provisional)) warnings.push({ code: "provisional_values", message: "Some ingredient values are provisional (derived, AI-estimated or typed by you), so the result is provisional too." });
  if (totals.incomplete.length) {
    warnings.push({ code: "missing_nutrients", message: `Not known for every ingredient: ${totals.incomplete.map((c) => NUTRIENT_BY_CODE[c].name.toLowerCase()).join(", ")}. Those totals are partial, not zero.` });
  }

  return {
    calculationVersion: CALCULATION_VERSION,
    ingredients: lines,
    ingredientWeightG: ingredientWeight.toString(),
    finalWeightG: finalWeight.toString(),
    yieldMethod,
    servingCount: servingCount?.toString() ?? null,
    averageServingWeightG: servingCount ? finalWeight.div(servingCount).toString() : null,
    totals,
    per100g: per100,
    perServing,
    warnings,
  };
}

function scaleTotals(totals: NutrientAmounts, fn: (value: Decimal) => Decimal): NutrientAmounts {
  const values: Partial<Record<NutrientCode, DecimalString>> = {};
  for (const code of NUTRIENT_CODES) {
    const value = totals.values[code];
    if (value != null) values[code] = fn(Decimal.from(value)).toString();
  }
  return { values, incomplete: totals.incomplete };
}

/** What a weighed serving of the finished dish contains: per-100 g × grams / 100. */
export function servingFromWeight(per100g: NutrientAmounts, servingGrams: DecimalString): NutrientAmounts {
  const grams = positive(servingGrams, "Serving weight");
  return scaleTotals(per100g, (v) => v.mul(grams).div(100));
}
