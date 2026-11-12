import { describe, expect, it } from "vitest";
import { type IngredientInput, RecipeInputError, calculateRecipe, servingFromWeight } from "./recipe-math";

// Hand-written fixtures. Values are illustrative dry-ingredient figures, not a validated recipe.
const dal: IngredientInput = {
  key: "dal",
  foodId: "f-dal",
  foodName: "Toor dal, dry",
  state: "dried",
  quantity: "100",
  unit: "g",
  basis: "per_100_g",
  densityGPerMl: null,
  per100: { energy_kcal: "335", protein_g: "22", carbohydrate_g: "57", fat_g: "1.5", fibre_g: "9" },
  factIds: { energy_kcal: "fact-dal-e" },
};
const oil: IngredientInput = {
  key: "oil",
  foodId: "f-oil",
  foodName: "Sunflower oil",
  state: "raw",
  quantity: "10",
  unit: "ml",
  basis: "per_100_g",
  densityGPerMl: "0.92",
  per100: { energy_kcal: "900", protein_g: "0", carbohydrate_g: "0", fat_g: "100", fibre_g: "0" },
};
const onion: IngredientInput = {
  key: "onion",
  foodId: "f-onion",
  foodName: "Onion, raw",
  state: "raw",
  quantity: "2",
  unit: "portion",
  portion: { id: "p-onion", label: "1 medium", grams: "80" },
  basis: "per_100_g",
  densityGPerMl: null,
  per100: { energy_kcal: "40", protein_g: "1.2", carbohydrate_g: "9", fat_g: "0.1", fibre_g: "1.7" },
};

describe("calculateRecipe", () => {
  it("sums exact ingredient contributions before any rounding", () => {
    const r = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "4", discardedFatG: null, yieldMethod: "measured" });
    // oil: 10 ml × 0.92 = 9.2 g → 82.8 kcal, 9.2 g fat. onion: 2 × 80 = 160 g → 64 kcal, 1.92 protein, 14.4 carbs, 0.16 fat, 2.72 fibre
    expect(r.ingredients.map((l) => l.grams)).toEqual(["100", "9.2", "160"]);
    expect(r.ingredients[1].basisAmount).toBe("9.2");
    expect(r.totals.values).toEqual({
      energy_kcal: "481.8", // 335 + 82.8 + 64
      protein_g: "23.92", // 22 + 0 + 1.92
      carbohydrate_g: "71.4", // 57 + 0 + 14.4
      fat_g: "10.86", // 1.5 + 9.2 + 0.16
      fibre_g: "11.72", // 9 + 0 + 2.72
    });
    expect(r.totals.incomplete).toEqual([]);
    expect(r.ingredientWeightG).toBe("269.2");
  });

  it("per-100 g follows the final yield; water changes concentration but not calories", () => {
    const thick = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    const watery = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "900", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    expect(thick.per100g.values.energy_kcal).toBe("80.3"); // 481.8 / 600 × 100
    expect(watery.per100g.values.energy_kcal).toBe("53.533333333"); // 481.8 / 900 × 100
    expect(thick.totals.values.energy_kcal).toBe(watery.totals.values.energy_kcal);
    expect(thick.yieldMethod).toBe("measured");
    expect(thick.warnings.map((w) => w.code)).not.toContain("final_weight_assumed");
  });

  it("per-serving follows the serving count and the average serving weight is separate from a weighed serving", () => {
    const r = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "4", discardedFatG: null, yieldMethod: "measured" });
    expect(r.perServing?.values.energy_kcal).toBe("120.45"); // 481.8 / 4
    expect(r.perServing?.values.protein_g).toBe("5.98");
    expect(r.averageServingWeightG).toBe("150");
    const six = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "6", discardedFatG: null, yieldMethod: "measured" });
    expect(six.perServing?.values.energy_kcal).toBe("80.3");
    // A weighed serving of 180 g uses its actual weight: 80.3 × 1.8 = 144.54
    expect(servingFromWeight(r.per100g, "180").values.energy_kcal).toBe("144.54");
  });

  it("assumes no weight change when the final weight is not measured, and says so", () => {
    const r = calculateRecipe([dal, onion], { finalCookedWeightG: null, servingCount: null, discardedFatG: null, yieldMethod: null });
    expect(r.finalWeightG).toBe("260");
    expect(r.yieldMethod).toBe("assumed_no_change");
    expect(r.warnings.some((w) => w.code === "final_weight_assumed")).toBe(true);
    expect(r.per100g.values.energy_kcal).toBe("153.461538462"); // 399 / 260 × 100
  });

  it("oil is included and its retention assumption is visible; discarded fat is subtracted at 9 kcal/g", () => {
    const retained = calculateRecipe([dal, oil], { finalCookedWeightG: "300", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    expect(retained.warnings.some((w) => w.code === "fat_fully_retained")).toBe(true);
    const drained = calculateRecipe([dal, oil], { finalCookedWeightG: "300", servingCount: null, discardedFatG: "4", yieldMethod: "measured" });
    expect(drained.totals.values.fat_g).toBe("6.7"); // 1.5 + 9.2 − 4
    expect(drained.totals.values.energy_kcal).toBe("381.8"); // 417.8 − 36
    expect(drained.warnings.some((w) => w.code === "discarded_fat_applied")).toBe(true);
    expect(() => calculateRecipe([dal, oil], { finalCookedWeightG: "300", servingCount: null, discardedFatG: "50", yieldMethod: "measured" })).toThrow(RecipeInputError);
  });

  it("keeps a missing nutrient missing instead of zero", () => {
    const noFibre: IngredientInput = { ...onion, key: "x", foodName: "Mystery veg", per100: { energy_kcal: "40", protein_g: "1", carbohydrate_g: "9", fat_g: "0.1" } };
    const r = calculateRecipe([dal, noFibre], { finalCookedWeightG: "300", servingCount: "2", discardedFatG: null, yieldMethod: "measured" });
    expect(r.totals.incomplete).toEqual(["fibre_g"]);
    expect(r.totals.values.fibre_g).toBe("9"); // dal only, flagged partial
    expect(r.per100g.incomplete).toEqual(["fibre_g"]);
    expect(r.perServing?.incomplete).toEqual(["fibre_g"]);
    expect(r.warnings.some((w) => w.code === "missing_nutrients")).toBe(true);
  });

  it("respects ingredient state: a cooked-state ingredient is flagged, dry/raw ones are not", () => {
    const cookedRice: IngredientInput = { ...dal, key: "rice", foodName: "Rice, boiled", state: "boiled", per100: { energy_kcal: "113.3", protein_g: "2.6", carbohydrate_g: "25.4", fat_g: "0.2", fibre_g: "1.2" } };
    const r = calculateRecipe([cookedRice, onion], { finalCookedWeightG: "260", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    const flagged = r.warnings.filter((w) => w.code === "cooked_ingredient");
    expect(flagged.map((w) => w.ingredientKey)).toEqual(["rice"]);
    // its values are still used as given: 113.3 kcal for 100 g boiled rice
    expect(r.ingredients[0].nutrients.values.energy_kcal).toBe("113.3");
  });

  it("needs density for millilitres of a per-100 g food, and the final weight when a mass is unknown", () => {
    expect(() => calculateRecipe([{ ...oil, densityGPerMl: null }], { finalCookedWeightG: "100", servingCount: null, discardedFatG: null, yieldMethod: null })).toThrow(/density/);
    const milkPerMl: IngredientInput = { ...oil, key: "milk", foodName: "Milk", basis: "per_100_ml", densityGPerMl: null, quantity: "200", unit: "ml", per100: { energy_kcal: "65", protein_g: "3.2", carbohydrate_g: "4.8", fat_g: "3.5", fibre_g: "0" } };
    expect(() => calculateRecipe([milkPerMl], { finalCookedWeightG: null, servingCount: null, discardedFatG: null, yieldMethod: null })).toThrow(/final cooked weight/);
    const ok = calculateRecipe([milkPerMl], { finalCookedWeightG: "200", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    expect(ok.ingredients[0].grams).toBeNull();
    expect(ok.totals.values.energy_kcal).toBe("130");
    expect(ok.warnings.some((w) => w.code === "density_unknown")).toBe(true);
  });

  it("flags provisional ingredient values and rejects empty or non-positive input", () => {
    const r = calculateRecipe([{ ...dal, provisional: true }], { finalCookedWeightG: "100", servingCount: null, discardedFatG: null, yieldMethod: "measured" });
    expect(r.warnings.some((w) => w.code === "provisional_values")).toBe(true);
    expect(() => calculateRecipe([], { finalCookedWeightG: "100", servingCount: null, discardedFatG: null, yieldMethod: null })).toThrow(RecipeInputError);
    expect(() => calculateRecipe([{ ...dal, quantity: "0" }], { finalCookedWeightG: "100", servingCount: null, discardedFatG: null, yieldMethod: null })).toThrow(RecipeInputError);
    expect(() => calculateRecipe([dal], { finalCookedWeightG: "100", servingCount: "-1", discardedFatG: null, yieldMethod: null })).toThrow(RecipeInputError);
  });

  it("is reproducible: identical inputs give identical output", () => {
    const a = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "4", discardedFatG: "2", yieldMethod: "measured" });
    const b = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "4", discardedFatG: "2", yieldMethod: "measured" });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.calculationVersion).toBe("recipe-1");
  });
});
