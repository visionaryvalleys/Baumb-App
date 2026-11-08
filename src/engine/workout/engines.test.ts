import { describe, expect, it } from "vitest";
import { FOODS } from "@/data/foods";
import { testGoal, testPlan, testState } from "@/calculations/test-helpers";
import { avoidReason } from "@/calculations/health";
import { buildMealPlan, DEFAULT_MEAL_PLAN } from "@/calculations/meal-plan";
import { DEFAULT_MEAL_SLOTS } from "@/calculations/nutrition";
import { calculateReadiness, calculateVolumeTrend } from "@/calculations/recovery";
import { evaluateAdaptivePlan, evaluateMonthlyPlan } from "@/calculations/review";
import { performanceFrom, progressBetween } from "@/calculations/strength-progress";
import { trainingExperience } from "@/calculations/strength";
import { calculateTargets } from "@/calculations/targets";
import { suggestNextLoad, weekStructure } from "@/calculations/workout";
import { daysBetween } from "@/lib/date";
import { getExercise } from "@/lib/exercises";
import { lastPerformance } from "@/lib/stats";
import type { AppState } from "@/lib/types";
import { decideNutritionAdjustment } from "@/engine/nutrition/adjustment";
import { readSignals } from "@/engine/shared/signals";
import { buildWorkoutUserContext } from "./context";
import { adaptationEngine, classificationEngine, exerciseEngine, mealPlanEngine, nutritionEnergyEngine, performanceEngine, planningEngine, prescriptionEngine, progressionEngine, recoveryEngine, volumeEngine } from "./engines";
import { runEngine } from "./contract";
import { programmeSession } from "./session";
import { BENCH_SETS, testWorkout } from "./test-fixtures";

const ASOF = "2026-11-05";
const NOW = Date.UTC(2026, 10, 5, 6, 0);

function state(): AppState {
  const plan = testPlan("2026-10-01");
  return testState({ goal: testGoal(), plans: [plan], activePlanId: plan.id });
}

function contextFor(journal: AppState) {
  const built = buildWorkoutUserContext(journal, { asOf: ASOF });
  if (!built.ok) throw new Error(built.reason);
  return built.context;
}

describe("workout engines", () => {
  it("builds today's session with the home screen's rules", () => {
    const journal = state();
    const context = contextFor(journal);
    const expected = programmeSession({
      goal: journal.goal,
      equipment: journal.profile.equipment,
      sex: journal.profile.sex,
      injuries: journal.profile.injuries,
      conditions: journal.profile.conditions,
      planBodyKg: journal.plans[0].bodyWeightKg,
      workouts: journal.workouts,
      recovery: journal.recovery,
      asOf: ASOF,
    });
    expect(context.session).toEqual(expected);
    expect(context.session.length).toBeGreaterThan(0);
  });

  it("matches suggestNextLoad for the exercise on today's session", () => {
    const journal = state();
    const exerciseId = contextFor(journal).session[0].exerciseId;
    journal.workouts = [testWorkout("w1", "2026-10-20", BENCH_SETS, exerciseId), testWorkout("w2", "2026-11-03", BENCH_SETS, exerciseId)];
    const context = contextFor(journal);
    const result = runEngine(progressionEngine, context, { exerciseId }, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const prescription = context.session.find((item) => item.exerciseId === exerciseId)!;
    const last = lastPerformance(journal.workouts, exerciseId, ASOF);
    const prior = last ? lastPerformance(journal.workouts, exerciseId, last.date) : null;
    const muscle = getExercise(exerciseId)?.muscle;
    const readiness = calculateReadiness(journal.recovery, ASOF, journal.plans[0].targets.sleepHours);
    const expected = suggestNextLoad(prescription, last?.sets ?? null, {
      readiness,
      volumeRatio: muscle ? calculateVolumeTrend(journal.workouts, muscle, ASOF).ratio : null,
      inDeficit: journal.plans[0].targets.energyAdjustment < 0,
      lowFuel: false,
      daysSinceLast: last ? daysBetween(last.date, ASOF) : null,
      blocked: avoidReason(exerciseId, journal.profile.injuries, journal.profile.conditions),
      priorSets: prior?.sets ?? null,
      technique: last?.technique ?? null,
    });
    expect(result.value.decision).toMatchObject(expected);
    expect(result.value.decision?.prescriptionSource).toBe("session");
  });

  it("matches week structure, catalogue selection, volume, and the saved experience", () => {
    const context = contextFor(state());
    const goal = context.profile.goal && context.profile.experience && context.profile.daysPerWeek != null
      ? { type: context.profile.goal, experience: context.profile.experience, daysPerWeek: context.profile.daysPerWeek, sessionMinutes: context.profile.sessionMinutes ?? 60 }
      : null;
    expect(goal).not.toBeNull();
    const plan = runEngine(planningEngine, context, {}, NOW);
    expect(plan.ok && plan.value.decision).toEqual(weekStructure(goal!));
    const selected = runEngine(exerciseEngine, context, {}, NOW);
    expect(selected.ok && selected.value.decision?.exerciseIds).toEqual(context.session.map((item) => item.exerciseId));
    const muscle = getExercise(context.session[0].exerciseId)?.muscle ?? "chest";
    const volume = runEngine(volumeEngine, context, { muscle }, NOW);
    expect(volume.ok && volume.value.decision).toEqual(calculateVolumeTrend([], muscle, ASOF));
    const level = runEngine(classificationEngine, context, {}, NOW);
    expect(level.ok && level.value.decision).toEqual({ reported: "intermediate", used: trainingExperience("intermediate", null), strengthOverall: null });
  });

  it("returns the session prescription and blocks an exercise the health list already excludes", () => {
    const journal = state();
    journal.profile.injuries = ["shoulder"];
    const context = contextFor(journal);
    const exerciseId = context.session[0].exerciseId;
    const prescribed = runEngine(prescriptionEngine, context, { exerciseId }, NOW);
    expect(prescribed.ok && prescribed.value.decision).toMatchObject({ ...context.session[0], source: "session" });
    const blocked = runEngine(adaptationEngine, context, { exerciseId: "bench-press" }, NOW);
    expect(blocked.ok && blocked.value.decision).toEqual({ allowed: false, reason: avoidReason("bench-press", ["shoulder"], []) });
    expect(blocked.ok && blocked.value.status).toBe("blocked");
  });

  it("matches the strength comparison for two logged sessions", () => {
    const journal = state();
    const exerciseId = contextFor(journal).session[0].exerciseId;
    journal.workouts = [testWorkout("w1", "2026-10-20", BENCH_SETS, exerciseId), testWorkout("w2", "2026-11-03", BENCH_SETS, exerciseId)];
    const context = contextFor(journal);
    const result = runEngine(performanceEngine, context, { exerciseId }, NOW);
    const last = lastPerformance(journal.workouts, exerciseId, ASOF)!;
    const prior = lastPerformance(journal.workouts, exerciseId, last.date);
    const current = performanceFrom(journal.workouts[1], journal.workouts[1].exercises[0]);
    const previous = prior ? performanceFrom(journal.workouts[0], journal.workouts[0].exercises[0]) : null;
    const expected = progressBetween(current, previous, { sets: 3, repsMin: 8, repsMax: 12 });
    expect(result.ok && result.value.decision).toEqual({ summary: expected.summary, direction: expected.direction });
  });

  it("leaves readiness unknown until recovery is logged", () => {
    const result = runEngine(recoveryEngine, contextFor(state()), {}, NOW);
    expect(result.ok && result.value.status).toBe("insufficient_data");
    expect(result.ok && result.value.decision).toBeNull();
  });
});

describe("nutrition engines", () => {
  it("matches the calorie formula and the saved meal plan", () => {
    const journal = state();
    const context = contextFor(journal);
    const energy = runEngine(nutritionEnergyEngine, context, {}, NOW);
    const expected = calculateTargets({
      weightKg: journal.plans[0].bodyWeightKg,
      heightCm: journal.profile.heightCm!,
      age: context.profile.ageYears!,
      sex: "male",
      lifestyle: "light",
      goal: journal.goal!,
      conditions: [],
      experience: "intermediate",
    });
    expect(energy.ok && energy.value.decision).toEqual(expected);
    const meals = runEngine(mealPlanEngine, context, {}, NOW);
    const built = buildMealPlan(journal.plans[0].targets.nutrition, DEFAULT_MEAL_SLOTS, journal.goal!.type, DEFAULT_MEAL_PLAN, FOODS, context.nutrition.habit);
    expect(meals.ok && meals.value.decision?.meals).toEqual(built.meals.map((meal) => ({ name: meal.slot.name, foods: meal.items.map((item) => item.food.id) })));
    expect(meals.ok && meals.value.decision?.catalogue).toBe("builtin");
  });

  it("returns the weekly and monthly review unchanged and does not apply it", () => {
    const journal = state();
    expect(decideNutritionAdjustment(journal, ASOF)).toEqual({ weekly: evaluateAdaptivePlan(journal, ASOF), monthly: evaluateMonthlyPlan(journal, ASOF) });
  });
});

describe("shared signals", () => {
  it("does not treat missing food logs as the cause of a worse session", () => {
    const read = readSignals({ performanceDirection: "down", readiness: "unknown", lowFuel: null, loggedDays: 0 });
    expect(read.hypotheses.map((item) => item.id)).toEqual(["unknown", "training"]);
    expect(read.hypotheses.some((item) => item.id === "fuel")).toBe(false);
    expect(read.observations.find((item) => item.source === "nutrition")?.reliable).toBe(false);
  });
});
