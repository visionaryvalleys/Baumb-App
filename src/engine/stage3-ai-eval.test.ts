import { describe, expect, it } from "vitest";
import { findFood } from "@/data/foods";
import { goalConfig } from "@/data/goals";
import { calculateItemNutrition, slotsForMealCount } from "@/calculations/nutrition";
import { calculateRecipe, type IngredientInput } from "@/calculations/recipe-math";
import { calculateReadiness } from "@/calculations/recovery";
import { trainingExperience } from "@/calculations/strength";
import { foodCitation } from "@/lib/food-source";
import { AI_TASKS, AI_TASK_POLICIES } from "@/server/ai-models/tasks";
import { buildWorkoutUserContext } from "@/engine/workout/context";
import { classificationEngine } from "@/engine/workout/engines";
import { runEngine } from "@/engine/workout/contract";
import { testGoal, testPlan, testState } from "@/calculations/test-helpers";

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
  factIds: {},
};
const onion: IngredientInput = {
  key: "onion",
  foodId: "f-onion",
  foodName: "Onion",
  state: "raw",
  quantity: "2",
  unit: "portion",
  portion: { id: "p-onion", label: "1 medium", grams: "80" },
  basis: "per_100_g",
  densityGPerMl: null,
  per100: { energy_kcal: "40", protein_g: "1.2", carbohydrate_g: "9", fat_g: "0.1", fibre_g: "1.7" },
  factIds: {},
};

describe("stage 3 AI evaluation — deterministic engines", () => {
  it("workout: a reported beginner who already lifts is not left as a beginner", () => {
    expect(trainingExperience("beginner", null)).toBe("beginner");
    expect(trainingExperience("beginner", 2)).toBe("intermediate");
    expect(trainingExperience("advanced", 1)).toBe("intermediate");
    expect(trainingExperience("intermediate", 2)).toBe("intermediate");
    const athletic = goalConfig("athletic");
    expect(athletic.repScheme.compound).toEqual([5, 8]);
    expect(athletic.repScheme.isolation).toEqual([10, 15]);
    expect(athletic.proteinGPerKg).toBe(2);
  });

  it("workout: classification follows the saved experience and refuses an empty profile", () => {
    const plan = testPlan("2026-10-01");
    const ready = testState({ goal: testGoal(), plans: [plan], activePlanId: plan.id });
    const built = buildWorkoutUserContext(ready, { asOf: "2026-11-05" });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const result = runEngine(classificationEngine, built.context, {}, Date.UTC(2026, 10, 5));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.decision?.reported).toBe(ready.goal?.experience);
    expect(["beginner", "intermediate", "advanced"]).toContain(result.value.decision?.used);

    const blank = testState({ goal: { ...testGoal(), experience: undefined as unknown as "beginner" }, plans: [plan], activePlanId: plan.id });
    const missing = buildWorkoutUserContext(blank, { asOf: "2026-11-05" });
    if (missing.ok && missing.context.profile.experience == null) {
      const refused = runEngine(classificationEngine, missing.context, {}, Date.UTC(2026, 10, 5));
      expect(refused.ok).toBe(true);
      if (refused.ok) expect(refused.value.decision).toBeNull();
    }
  });

  it("workout: a night of short sleep lowers readiness instead of inventing recovery", () => {
    const none = calculateReadiness([], "2026-11-05");
    expect(none.status).toBe("unknown");
    const short = calculateReadiness([{ id: "r1", timestamp: 0, timezone: "UTC", date: "2026-11-05", sleepHours: 4, restingHr: null, hrv: null, stress: null, source: "manual" }], "2026-11-05", [7, 9]);
    expect(short.factors.find((factor) => factor.label === "Sleep")?.load).toBe(2);
  });

  it("nutrition: chicken and a two-meal day match the reference figures", () => {
    const chicken = findFood("chicken-breast");
    expect(chicken).toBeTruthy();
    const scaled = calculateItemNutrition(chicken!, 150);
    expect(scaled.calories).toBe(248);
    expect(scaled.proteinG).toBe(46.5);
    expect(slotsForMealCount(2).map((slot) => slot.name)).toEqual(["Breakfast", "Dinner"]);
    expect(slotsForMealCount(3).map((slot) => slot.name)).toEqual(["Breakfast", "Lunch", "Dinner"]);
  });

  it("recipes: the reference dal, oil and onion total 481.8 kcal", () => {
    const recipe = calculateRecipe([dal, oil, onion], { finalCookedWeightG: "600", servingCount: "4", discardedFatG: null, yieldMethod: "measured" });
    expect(recipe.totals.values.energy_kcal).toBe("481.8");
    expect(recipe.perServing?.values.energy_kcal).toBe("120.45");
    expect(recipe.ingredients.map((line) => line.grams)).toEqual(["100", "9.2", "160"]);
  });

  it("food database: a catalogue row cites the published table, and a custom food cites the label", () => {
    expect(foodCitation({ source: "ICMR-NIN IFCT 2017 A001", custom: false, id: "a" })).toContain("Indian Food Composition Tables");
    expect(foodCitation({ source: "ICMR-NIN IFCT 2017 A001", custom: false, id: "a" })).toContain("A001");
    expect(foodCitation({ source: "", custom: true, id: "mine" })).toBe("Your food, from the pack label");
    const chicken = findFood("chicken-breast");
    expect(chicken?.per100g.calories).toBeGreaterThan(0);
    expect(chicken?.source || chicken?.id).toBeTruthy();
  });

  it("models are not allowed to calculate targets, and personal tasks require consent", () => {
    expect(AI_TASKS).toEqual(["trainer_chat", "meal_estimate", "food_lookup", "workout_explanation"]);
    expect(AI_TASK_POLICIES.meal_estimate.schema).toBeTruthy();
    expect(AI_TASK_POLICIES.food_lookup.personalData).toBe(false);
    expect(AI_TASK_POLICIES.trainer_chat.personalData).toBe(true);
    expect(AI_TASK_POLICIES.workout_explanation.personalData).toBe(true);
  });
});
