import { goalConfig } from "@/data/goals";
import { FOODS } from "@/data/foods";
import { avoidReason } from "@/calculations/health";
import { buildMealPlan, DEFAULT_MEAL_PLAN } from "@/calculations/meal-plan";
import { DEFAULT_MEAL_SLOTS } from "@/calculations/nutrition";
import { calculateVolumeTrend } from "@/calculations/recovery";
import { performanceFrom, progressBetween } from "@/calculations/strength-progress";
import { calculateTargets } from "@/calculations/targets";
import { pickExercise, prescribe, suggestNextLoad, weekStructure } from "@/calculations/workout";
import { type StrengthLevel, trainingExperience } from "@/calculations/strength";
import { daysBetween } from "@/lib/date";
import { getExercise } from "@/lib/exercises";
import type { ExercisePrescription, Goal, MovementPattern, MuscleGroup, Workout, WorkoutSet } from "@/lib/types";
import type { EngineEvaluation, SubEngine } from "./contract";
import type { WorkoutUserContext } from "./context";
import { fromProgressionAction, isOneOf } from "./enums";
import type { NormalizedExercise, NormalizedWorkout } from "./validation";
import { invalid, isRecord, valid } from "./validation";

const DAY = 86_400_000;
const MUSCLES = ["chest", "back", "legs", "shoulders", "arms", "core", "full body", "cardio"] as const;
const PATTERNS = [
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "squat",
  "hinge",
  "lunge",
  "core",
  "conditioning",
  "chest_iso",
  "shoulder_iso",
  "rear_delt",
  "biceps",
  "triceps",
  "quad_iso",
  "hamstring_iso",
  "calves",
  "mobility",
] as const;

function base<D>(partial: Omit<EngineEvaluation<NoInfer<D>>, "confidence" | "missingData" | "safety"> & Partial<Pick<EngineEvaluation<NoInfer<D>>, "confidence" | "missingData" | "safety">>): EngineEvaluation<D> {
  return {
    confidence: partial.confidence ?? { level: "high", reasons: [], toImprove: [] },
    missingData: partial.missingData ?? [],
    safety: partial.safety ?? { status: "clear", reasonCodes: [] },
    ...partial,
  };
}

function goalFrom(context: WorkoutUserContext): Goal | null {
  const profile = context.profile;
  if (!profile.goal || !profile.experience || profile.daysPerWeek == null || profile.sessionMinutes == null) return null;
  return {
    id: "context",
    createdAt: 0,
    type: profile.goal,
    targetWeightKg: profile.targetWeightKg,
    targetBodyFatPct: profile.targetBodyFatPct,
    experience: profile.experience,
    daysPerWeek: profile.daysPerWeek,
    sessionMinutes: profile.sessionMinutes,
    ...(profile.split ? { split: profile.split } : {}),
    ...(profile.trainingPlace ? { trainingPlace: profile.trainingPlace } : {}),
  };
}

function level(value: number | null): StrengthLevel | null {
  return value === 0 || value === 1 || value === 2 || value === 3 || value === 4 ? value : null;
}

function toSets(exercise: NormalizedExercise): WorkoutSet[] {
  return exercise.sets.filter((set) => !set.warmup && set.reps > 0).map((set) => ({ reps: set.reps, weightKg: set.loadKg, warmup: false, rir: set.rir ?? undefined, rpe: set.rpe ?? undefined }));
}

function toWorkouts(workouts: NormalizedWorkout[]): Workout[] {
  return workouts.map((workout) => ({
    id: workout.id,
    name: "",
    type: workout.type,
    date: workout.date,
    durationMin: workout.durationMin ?? 0,
    notes: "",
    createdAt: 0,
    exercises: workout.exercises.map((exercise) => ({ exerciseId: exercise.exerciseId, technique: exercise.technique, sets: toSets(exercise) })),
  }));
}

function sessionsBefore(context: WorkoutUserContext, exerciseId: string) {
  return [...context.history.earlier, ...context.history.workouts]
    .filter((workout) => workout.date < context.asOf)
    .flatMap((workout) => workout.exercises.filter((exercise) => exercise.exerciseId === exerciseId).map((exercise) => ({ workout, exercise, sets: toSets(exercise) })))
    .filter((row) => row.sets.length > 0)
    .sort((a, b) => a.workout.date.localeCompare(b.workout.date) || a.workout.id.localeCompare(b.workout.id));
}

function empty(raw: unknown) {
  return raw == null || (isRecord(raw) && Object.keys(raw).length === 0);
}

export const classificationEngine: SubEngine<Record<string, never>, { reported: string; used: string; strengthOverall: number | null }> = {
  id: "classification",
  version: 1,
  ruleVersion: 1,
  ttlMs: 7 * DAY,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "Classification takes no input." }])),
  evaluate: ({ context }): EngineEvaluation<{ reported: string; used: string; strengthOverall: number | null }> => {
    if (!context.profile.experience)
      return base({ status: "insufficient_data", decision: null, subject: "user", reasonCodes: ["insufficient_history"], missingData: ["experience"], confidence: { level: "low", reasons: ["insufficient_history"], toImprove: ["experience"] } });
    const strengthOverall = level(context.profile.strengthOverall);
    return base({
      status: "ok",
      decision: { reported: context.profile.experience, used: trainingExperience(context.profile.experience, strengthOverall), strengthOverall },
      subject: "user",
      reasonCodes: strengthOverall == null ? ["insufficient_history"] : [],
      missingData: strengthOverall == null ? ["history"] : [],
      confidence: { level: strengthOverall == null ? "moderate" : "high", reasons: strengthOverall == null ? ["insufficient_history"] : [], toImprove: [] },
    });
  },
};

export const planningEngine: SubEngine<Record<string, never>, ReturnType<typeof weekStructure>> = {
  id: "planning",
  version: 1,
  ruleVersion: 1,
  ttlMs: 7 * DAY,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "Planning takes no input." }])),
  evaluate: ({ context }): EngineEvaluation<ReturnType<typeof weekStructure>> => {
    const goal = goalFrom(context);
    if (!goal) return base({ status: "insufficient_data", decision: null, subject: "week", reasonCodes: ["insufficient_history"], missingData: ["goal", "experience"] });
    return base({ status: "ok", decision: weekStructure(goal), subject: "week", reasonCodes: [] });
  },
};

export const exerciseEngine: SubEngine<{ pattern?: MovementPattern }, { exerciseId: string | null; exerciseIds: string[] }> = {
  id: "exercise",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => {
    if (empty(raw)) return valid({});
    if (isRecord(raw) && isOneOf(PATTERNS, raw.pattern)) return valid({ pattern: raw.pattern });
    return invalid([{ path: "pattern", code: "unknown_value", message: "pattern must be a known movement." }]);
  },
  evaluate: ({ context, payload }): EngineEvaluation<{ exerciseId: string | null; exerciseIds: string[] }> => {
    const exerciseIds = context.session.map((item) => item.exerciseId);
    if (!payload.pattern) return base({ status: "ok", decision: { exerciseId: exerciseIds[0] ?? null, exerciseIds }, subject: "session", reasonCodes: exerciseIds.length ? [] : ["insufficient_history"] });
    const goal = goalFrom(context);
    if (!goal || !context.profile.equipment)
      return base({ status: "insufficient_data", decision: null, subject: `pattern:${payload.pattern}`, reasonCodes: ["insufficient_history"], missingData: ["goal", "experience"] });
    const picked = pickExercise(payload.pattern, context.profile.equipment, trainingExperience(goal.experience, level(context.profile.strengthOverall)), new Set(context.constraints.avoidExerciseIds));
    return base({ status: "ok", decision: { exerciseId: picked?.id ?? null, exerciseIds }, subject: `pattern:${payload.pattern}`, reasonCodes: picked ? [] : ["injury_restriction"] });
  },
};

export const prescriptionEngine: SubEngine<{ exerciseId: string }, ExercisePrescription & { source: "session" | "catalogue" }> = {
  id: "prescription",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => (isRecord(raw) && typeof raw.exerciseId === "string" ? valid({ exerciseId: raw.exerciseId }) : invalid([{ path: "exerciseId", code: "required", message: "exerciseId is required." }])),
  evaluate: ({ context, payload }): EngineEvaluation<ExercisePrescription & { source: "session" | "catalogue" }> => {
    const subject = `exercise:${payload.exerciseId}`;
    const onSession = context.session.find((item) => item.exerciseId === payload.exerciseId);
    if (onSession) return base({ status: "ok", decision: { ...onSession, source: "session" }, subject, reasonCodes: [] });
    const goal = goalFrom(context);
    const exercise = getExercise(payload.exerciseId);
    if (!goal || !exercise) return base({ status: "insufficient_data", decision: null, subject, reasonCodes: ["insufficient_history"], missingData: goal ? [] : ["goal"] });
    return base({
      status: "ok",
      decision: { ...prescribe(exercise, goalConfig(goal.type).repScheme, trainingExperience(goal.experience, level(context.profile.strengthOverall))), source: "catalogue" },
      subject,
      reasonCodes: [],
      confidence: { level: "moderate", reasons: ["insufficient_history"], toImprove: [] },
    });
  },
};

export const progressionEngine: SubEngine<{ exerciseId: string }, ReturnType<typeof suggestNextLoad> & { actionCode: string; prescriptionSource: "session" | "catalogue" }> = {
  id: "progression",
  version: 1,
  ruleVersion: 1,
  ttlMs: DAY,
  validatePayload: (raw) => (isRecord(raw) && typeof raw.exerciseId === "string" ? valid({ exerciseId: raw.exerciseId }) : invalid([{ path: "exerciseId", code: "required", message: "exerciseId is required." }])),
  evaluate: ({ context, payload }): EngineEvaluation<ReturnType<typeof suggestNextLoad> & { actionCode: string; prescriptionSource: "session" | "catalogue" }> => {
    const goal = goalFrom(context);
    const exercise = getExercise(payload.exerciseId);
    const subject = `exercise:${payload.exerciseId}`;
    if (!goal || !exercise) return base({ status: "insufficient_data", decision: null, subject, reasonCodes: ["insufficient_history"], missingData: goal ? [] : ["goal"] });
    const onSession = context.session.find((item) => item.exerciseId === payload.exerciseId);
    const used = trainingExperience(goal.experience, level(context.profile.strengthOverall));
    const prescription = onSession ?? prescribe(exercise, goalConfig(goal.type).repScheme, used);
    const sessions = sessionsBefore(context, payload.exerciseId);
    const latest = sessions.at(-1);
    const prior = sessions.at(-2);
    const blocked = context.constraints.injuryDay ? "This day is marked as an injury day. Rest it, and do not add load." : avoidReason(payload.exerciseId, context.constraints.injuries, context.constraints.conditions);
    const suggestion = suggestNextLoad(prescription, latest?.sets ?? null, {
      readiness: { status: context.readiness.status, date: context.asOf, factors: [], summary: context.readiness.summary },
      volumeRatio: calculateVolumeTrend(toWorkouts([...context.history.earlier, ...context.history.workouts]), exercise.muscle, context.asOf).ratio,
      inDeficit: context.plan?.inDeficit ?? false,
      lowFuel: context.nutrition.lowFuel ?? false,
      daysSinceLast: latest ? daysBetween(latest.workout.date, context.asOf) : null,
      blocked,
      priorSets: prior?.sets ?? null,
      technique: latest?.exercise.technique ?? null,
    });
    const stopped = blocked != null;
    return base({
      status: stopped ? "blocked" : "ok",
      decision: { ...suggestion, actionCode: fromProgressionAction(suggestion.action), prescriptionSource: onSession ? "session" : "catalogue" },
      subject,
      reasonCodes: stopped ? [context.constraints.injuryDay ? "injury_day" : "injury_restriction"] : [],
      safety: stopped ? { status: "blocked", reasonCodes: [context.constraints.injuryDay ? "injury_day" : "injury_restriction"] } : { status: "clear", reasonCodes: [] },
      confidence: { level: context.dataQuality.setsWithEffort > 0 ? "high" : "moderate", reasons: context.dataQuality.setsWithEffort > 0 ? [] : ["effort_unknown"], toImprove: context.dataQuality.setsWithEffort > 0 ? [] : ["effort"] },
    });
  },
};

export const volumeEngine: SubEngine<{ muscle: MuscleGroup }, { thisWeekSets: number; baselineSets: number | null; ratio: number | null }> = {
  id: "volume",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => (isRecord(raw) && isOneOf(MUSCLES, raw.muscle) ? valid({ muscle: raw.muscle }) : invalid([{ path: "muscle", code: "unknown_value", message: "muscle must be a catalogue group." }])),
  evaluate: ({ context, payload }): EngineEvaluation<{ thisWeekSets: number; baselineSets: number | null; ratio: number | null }> =>
    base({ status: "ok", decision: calculateVolumeTrend(toWorkouts([...context.history.earlier, ...context.history.workouts]), payload.muscle, context.asOf), subject: `muscle:${payload.muscle}`, reasonCodes: [] }),
};

export const recoveryEngine: SubEngine<Record<string, never>, { status: WorkoutUserContext["readiness"]["status"]; summary: string }> = {
  id: "recovery",
  version: 1,
  ruleVersion: 1,
  ttlMs: DAY,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "Recovery takes no input." }])),
  evaluate: ({ context }): EngineEvaluation<{ status: WorkoutUserContext["readiness"]["status"]; summary: string }> => {
    if (context.readiness.status === "unknown")
      return base({ status: "insufficient_data", decision: null, subject: "readiness", reasonCodes: ["low_readiness"], missingData: ["recovery"], confidence: { level: "low", reasons: ["low_readiness"], toImprove: ["recovery"] } });
    const eased = context.readiness.status === "poor" || context.readiness.status === "reduced";
    return base({
      status: "ok",
      decision: { status: context.readiness.status, summary: context.readiness.summary },
      subject: "readiness",
      reasonCodes: eased ? ["low_readiness"] : [],
      safety: eased ? { status: "caution", reasonCodes: ["low_readiness"] } : { status: "clear", reasonCodes: [] },
    });
  },
};

export const adaptationEngine: SubEngine<{ exerciseId: string }, { allowed: boolean; reason: string | null }> = {
  id: "adaptation",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => (isRecord(raw) && typeof raw.exerciseId === "string" ? valid({ exerciseId: raw.exerciseId }) : invalid([{ path: "exerciseId", code: "required", message: "exerciseId is required." }])),
  evaluate: ({ context, payload }): EngineEvaluation<{ allowed: boolean; reason: string | null }> => {
    const reason = context.constraints.injuryDay ? "This day is marked as an injury day. Rest it, and do not add load." : avoidReason(payload.exerciseId, context.constraints.injuries, context.constraints.conditions);
    const blocked = reason != null;
    return base({
      status: blocked ? "blocked" : "ok",
      decision: { allowed: !blocked, reason },
      subject: `exercise:${payload.exerciseId}`,
      reasonCodes: blocked ? [context.constraints.injuryDay ? "injury_day" : "injury_restriction"] : [],
      safety: blocked ? { status: "blocked", reasonCodes: [context.constraints.injuryDay ? "injury_day" : "injury_restriction"] } : { status: "clear", reasonCodes: [] },
    });
  },
};

export const performanceEngine: SubEngine<{ exerciseId: string }, { summary: string; direction: string }> = {
  id: "performance",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => (isRecord(raw) && typeof raw.exerciseId === "string" ? valid({ exerciseId: raw.exerciseId }) : invalid([{ path: "exerciseId", code: "required", message: "exerciseId is required." }])),
  evaluate: ({ context, payload }): EngineEvaluation<{ summary: string; direction: string }> => {
    const sessions = sessionsBefore(context, payload.exerciseId);
    const latest = sessions.at(-1);
    if (!latest) return base({ status: "insufficient_data", decision: null, subject: `exercise:${payload.exerciseId}`, reasonCodes: ["no_history"], missingData: ["history"] });
    const current = performanceFrom(toWorkouts([latest.workout])[0], { exerciseId: payload.exerciseId, sets: latest.sets, technique: latest.exercise.technique });
    const previous = sessions.at(-2);
    const prior = previous ? performanceFrom(toWorkouts([previous.workout])[0], { exerciseId: payload.exerciseId, sets: previous.sets, technique: previous.exercise.technique }) : null;
    const planned = latest.exercise.planned;
    const progress = progressBetween(current, prior, planned ? { sets: planned.sets, repsMin: planned.repsMin, repsMax: planned.repsMax } : undefined);
    return base({ status: "ok", decision: { summary: progress.summary, direction: progress.direction }, subject: `exercise:${payload.exerciseId}`, reasonCodes: [] });
  },
};

function targetsFor(context: WorkoutUserContext) {
  const goal = goalFrom(context);
  const profile = context.profile;
  if (!goal || profile.ageYears == null || profile.heightCm == null || profile.bodyWeightKg == null || !profile.sex || !profile.lifestyle) return null;
  return calculateTargets({
    weightKg: profile.bodyWeightKg,
    heightCm: profile.heightCm,
    age: profile.ageYears,
    sex: profile.sex,
    lifestyle: profile.lifestyle,
    goal,
    conditions: context.constraints.conditions,
    experience: goal.experience,
  });
}

export const nutritionEnergyEngine: SubEngine<Record<string, never>, NonNullable<ReturnType<typeof calculateTargets>>> = {
  id: "nutrition_energy",
  version: 1,
  ruleVersion: 1,
  ttlMs: 7 * DAY,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "Energy takes no input." }])),
  evaluate: ({ context }): EngineEvaluation<NonNullable<ReturnType<typeof calculateTargets>>> => {
    const result = targetsFor(context);
    if (!result)
      return base({ status: "insufficient_data", decision: null, subject: "energy", reasonCodes: ["insufficient_history"], missingData: ["age", "sex", "body_weight", "goal"], confidence: { level: "low", reasons: ["insufficient_history"], toImprove: ["age", "sex", "body_weight", "goal"] } });
    return base({ status: "ok", decision: result, subject: "energy", reasonCodes: [] });
  },
};

export const nutritionAdjustmentEngine: SubEngine<Record<string, never>, null> = {
  id: "nutrition_adjustment",
  version: 1,
  ruleVersion: 1,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "Adjustment takes no input." }])),
  evaluate: (): EngineEvaluation<null> =>
    base({
      status: "insufficient_data",
      decision: null,
      subject: "calories",
      reasonCodes: ["insufficient_history"],
      missingData: ["history", "nutrition", "body_weight"],
      confidence: { level: "low", reasons: ["insufficient_history"], toImprove: ["history", "nutrition", "body_weight"] },
    }),
};

export const mealPlanEngine: SubEngine<Record<string, never>, { catalogue: "builtin"; meals: { name: string; foods: string[] }[] }> = {
  id: "meal_plan",
  version: 1,
  ruleVersion: 1,
  ttlMs: DAY,
  validatePayload: (raw) => (empty(raw) ? valid({}) : invalid([{ path: "payload", code: "unknown_value", message: "The meal plan is read from the journal." }])),
  evaluate: ({ context }): EngineEvaluation<{ catalogue: "builtin"; meals: { name: string; foods: string[] }[] }> => {
    const goal = context.profile.goal;
    const target = context.plan?.nutrition;
    if (!goal || !target) return base({ status: "insufficient_data", decision: null, subject: "meals", reasonCodes: ["insufficient_history"], missingData: ["goal", "plan"] });
    const plan = buildMealPlan(target, context.mealSlots ?? DEFAULT_MEAL_SLOTS, goal, context.mealPlan ?? DEFAULT_MEAL_PLAN, FOODS, context.nutrition.habit);
    return base({
      status: "ok",
      decision: { catalogue: "builtin", meals: plan.meals.map((meal) => ({ name: meal.slot.name, foods: meal.items.map((item) => item.food.id) })) },
      subject: "meals",
      reasonCodes: [],
      confidence: { level: "high", reasons: [], toImprove: [] },
    });
  },
};

export const workoutEngines = [
  classificationEngine,
  planningEngine,
  exerciseEngine,
  prescriptionEngine,
  progressionEngine,
  volumeEngine,
  recoveryEngine,
  adaptationEngine,
  performanceEngine,
] as unknown as SubEngine<never, unknown>[];

export const nutritionEngines = [nutritionEnergyEngine, nutritionAdjustmentEngine, mealPlanEngine] as unknown as SubEngine<never, unknown>[];
