import { activePlanOn } from "@/calculations/calendar";
import { healthConstraints } from "@/calculations/health";
import { calculateIntakeImpact } from "@/calculations/intake-impact";
import { type Readiness, calculateReadiness } from "@/calculations/recovery";
import { addDays, localDateKey } from "@/lib/date";
import { isJournalEnvelope } from "@/lib/journal-envelope";
import { eatingHabit, type EatingHabit } from "@/calculations/eating-habit";
import { currentAge } from "@/calculations/energy";
import { strengthProfile } from "@/calculations/strength";
import type { DietPreference, EquipmentAccess, ExercisePrescription, Experience, Goal, GoalType, HealthCondition, InjuryArea, Lifestyle, LocalDate, MealItem, MealPlanChoice, MealPlanPrefs, MealRole, MealSlot, NutritionProfile, PlanVersion, RecoveryEntry, Sex, SplitPreference, StrengthTest, UnitSystem, Workout } from "@/lib/types";
import { programmeSession } from "./session";
import { AGE_BANDS, type AgeBand, EQUIPMENT_ACCESS, EXPERIENCE_LEVELS, GOAL_TYPES, HEALTH_CONDITIONS, INJURY_AREAS, MISSING_DATA, type MissingData, SEXES, SPLITS, isOneOf } from "./enums";
import { LIMITS, isLocalDate, isTimeZone } from "./units";
import { type Issue, type NormalizedExercise, type NormalizedSet, type NormalizedWorkout, isRecord, readWorkouts, validId } from "./validation";

/** Bump when the shape or derivation of the context changes, so stored decisions can be told apart. */
export const CONTEXT_VERSION = 2;
export const DEFAULT_HISTORY_DAYS = 90;
export const MAX_HISTORY_DAYS = 366;

export interface WorkoutUserContext {
  contextVersion: typeof CONTEXT_VERSION;
  /** The user's local date the context describes. Supplied by the caller, never read from a clock. */
  asOf: LocalDate;
  timezone: string | null;
  profile: {
    ageBand: AgeBand | null;
    /** Whole years on `asOf`, from the saved age and the date it was recorded. */
    ageYears: number | null;
    sex: Sex | null;
    lifestyle: Lifestyle | null;
    targetWeightKg: number | null;
    targetBodyFatPct: number | null;
    heightCm: number | null;
    bodyWeightKg: number | null;
    unitSystem: UnitSystem;
    experience: Experience | null;
    goal: GoalType | null;
    daysPerWeek: number | null;
    sessionMinutes: number | null;
    split: SplitPreference | null;
    trainingPlace: "gym" | "home" | null;
    equipment: EquipmentAccess | null;
    /** Strength-test level the plan generator already uses, or null when no test can be scored. */
    strengthOverall: number | null;
  };
  /** Today's programme, built with the same rules as the home screen. */
  session: ExercisePrescription[];
  mealPlan: MealPlanPrefs | null;
  mealSlots: MealSlot[] | null;
  constraints: {
    injuries: Exclude<InjuryArea, "none">[];
    conditions: Exclude<HealthCondition, "none">[];
    /** `asOf` is marked as an injury day. */
    injuryDay: boolean;
    onVacation: boolean;
    /** Catalogue ids the saved injuries and conditions rule out, sorted. */
    avoidExerciseIds: string[];
  };
  plan: {
    id: string;
    version: number;
    effectiveFrom: LocalDate;
    energyAdjustmentKcal: number;
    inDeficit: boolean;
    nutrition: NutritionProfile | null;
    bodyWeightKg: number | null;
  } | null;
  readiness: { status: Readiness; signals: string[]; summary: string };
  nutrition: { loggedDays: number; intakeRatio: number | null; lowFuel: boolean | null; habit: EatingHabit | null };
  history: { from: LocalDate; to: LocalDate; workouts: NormalizedWorkout[]; earlier: NormalizedWorkout[] };
  dataQuality: {
    missing: MissingData[];
    rejectedWorkouts: number;
    futureWorkouts: number;
    workingSets: number;
    setsWithEffort: number;
    /** Share of working sets with RIR or RPE, or null when there are no working sets. */
    effortCoverage: number | null;
    warningCount: number;
  };
}

export type ContextResult =
  | { ok: true; context: WorkoutUserContext; warnings: Issue[] }
  | { ok: false; reason: "encrypted" | "invalid_journal" | "invalid_date"; issues: Issue[] };

export interface ContextOptions {
  asOf: LocalDate;
  historyDays?: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const inRange = (v: unknown, min: number, max: number): v is number => finite(v) && v >= min && v <= max;

/** Sets that count as work: not warm-ups, at least one repetition. */
export function workingSets(exercise: Pick<NormalizedExercise, "sets">): NormalizedSet[] {
  return exercise.sets.filter((s) => !s.warmup && s.reps > 0);
}

/** The local date to evaluate for, from the journal's saved zone (UTC when it has none). */
export function contextDateFor(journal: unknown, now: number): LocalDate {
  const zone = isRecord(journal) && isRecord(journal.profile) && isTimeZone(journal.profile.timezone) ? journal.profile.timezone : "UTC";
  return localDateKey(now, zone);
}

const LIFESTYLES = ["sedentary", "light", "moderate", "active"] as const;

function ageYears(age: unknown, recordedOn: unknown, asOf: LocalDate): number | null {
  if (age != null && typeof age !== "number") return null;
  const years = currentAge({ age: (age as number | null) ?? null, ageRecordedOn: isLocalDate(recordedOn) ? recordedOn : null }, asOf);
  return years != null && inRange(years, 1, 120) ? years : null;
}

function ageBand(age: unknown, recordedOn: unknown, asOf: LocalDate): AgeBand | null {
  const years = ageYears(age, recordedOn, asOf);
  if (years == null) return null;
  if (years < 18) return AGE_BANDS[0];
  if (years < 30) return AGE_BANDS[1];
  if (years < 40) return AGE_BANDS[2];
  if (years < 50) return AGE_BANDS[3];
  if (years < 60) return AGE_BANDS[4];
  return AGE_BANDS[5];
}

function pickList<T extends string>(list: readonly T[], raw: unknown): T[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((v): v is T => isOneOf(list, v)))].sort();
}

function validPlans(raw: unknown): PlanVersion[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is PlanVersion => {
    if (!isRecord(p) || !validId(p.id) || !finite(p.version) || !isLocalDate(p.effectiveFrom) || !isRecord(p.targets)) return false;
    const t = p.targets;
    return finite(t.energyAdjustment) && isRecord(t.nutrition) && finite(t.nutrition.calories) && (t.sleepHours == null || (Array.isArray(t.sleepHours) && t.sleepHours.length === 2 && t.sleepHours.every(finite)));
  });
}

function validMeals(raw: unknown): MealItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is MealItem => isRecord(m) && isLocalDate(m.date) && isRecord(m.nutrition) && inRange(m.nutrition.calories, 0, 20_000));
}

function validRecovery(raw: unknown): RecoveryEntry[] {
  if (!Array.isArray(raw)) return [];
  const opt = (v: unknown, min: number, max: number) => v == null || inRange(v, min, max);
  return raw.filter(
    (r): r is RecoveryEntry => isRecord(r) && isLocalDate(r.date) && opt(r.sleepHours, 0, 24) && opt(r.restingHr, 20, 250) && opt(r.hrv, 0, 500) && opt(r.stress, 1, 5),
  );
}

function latestWeightKg(raw: unknown, asOf: LocalDate): number | null {
  if (!Array.isArray(raw)) return null;
  let best: { date: string; kg: number } | null = null;
  for (const w of raw) {
    if (!isRecord(w) || !isLocalDate(w.date) || w.date > asOf || !inRange(w.weightKg, 20, 400)) continue;
    if (!best || w.date > best.date) best = { date: w.date, kg: w.weightKg };
  }
  return best?.kg ?? null;
}

const DIETS = ["veg", "egg", "nonveg"] as const;
const MEAL_ROLES = ["protein", "carb", "veg", "fruit", "fat"] as const;

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function strengthTests(raw: unknown): StrengthTest[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tests: StrengthTest[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !validId(item.exerciseId) || !finiteNumber(item.weightKg) || !finiteNumber(item.reps)) continue;
    tests.push({ exerciseId: item.exerciseId, weightKg: item.weightKg, reps: item.reps });
  }
  return tests.length ? tests : undefined;
}

function prescription(raw: unknown): ExercisePrescription | null {
  if (!isRecord(raw) || !validId(raw.exerciseId)) return null;
  const { sets, repsMin, repsMax, restSec, rpeTarget, startKg } = raw;
  if (!finiteNumber(sets) || !finiteNumber(repsMin) || !finiteNumber(repsMax) || !finiteNumber(restSec) || !finiteNumber(rpeTarget)) return null;
  return { exerciseId: raw.exerciseId, sets, repsMin, repsMax, restSec, rpeTarget, ...(finiteNumber(startKg) ? { startKg } : {}) };
}

function dayRoutines(raw: unknown): Goal["dayRoutines"] {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((item) => {
    if (!isRecord(item) || typeof item.splitId !== "string" || !Array.isArray(item.exercises)) return { splitId: "", exercises: [] };
    const exercises: ExercisePrescription[] = [];
    for (const entry of item.exercises) {
      const parsed = prescription(entry);
      if (!parsed) return { splitId: "", exercises: [] };
      exercises.push(parsed);
    }
    return { splitId: item.splitId, exercises };
  });
}

function asGoal(source: Record<string, unknown> | null): Goal | null {
  if (!source || !isOneOf(GOAL_TYPES, source.type) || !isOneOf(EXPERIENCE_LEVELS, source.experience)) return null;
  if (!inRange(source.daysPerWeek, 1, 7) || !Number.isInteger(source.daysPerWeek)) return null;
  if (!inRange(source.sessionMinutes, 5, LIMITS.durationMinMax)) return null;
  return {
    id: validId(source.id) ? source.id : "context",
    createdAt: 0,
    type: source.type,
    targetWeightKg: inRange(source.targetWeightKg, 20, 400) ? source.targetWeightKg : null,
    targetBodyFatPct: inRange(source.targetBodyFatPct, 2, 70) ? source.targetBodyFatPct : null,
    experience: source.experience,
    daysPerWeek: source.daysPerWeek,
    sessionMinutes: source.sessionMinutes,
    ...(isOneOf(SPLITS, source.split) ? { split: source.split } : {}),
    ...(Array.isArray(source.daySplits) && source.daySplits.every((item) => typeof item === "string") ? { daySplits: source.daySplits } : {}),
    ...(source.dayRoutines == null ? {} : { dayRoutines: dayRoutines(source.dayRoutines) }),
    ...(source.trainingPlace === "gym" || source.trainingPlace === "home" ? { trainingPlace: source.trainingPlace } : {}),
    ...(strengthTests(source.strengthTests) ? { strengthTests: strengthTests(source.strengthTests) } : {}),
  };
}

function nutritionOf(plan: PlanVersion): NutritionProfile | null {
  const nutrition = plan.targets.nutrition;
  if (!isRecord(nutrition)) return null;
  if (![nutrition.calories, nutrition.proteinG, nutrition.carbsG, nutrition.fatG, nutrition.fiberG].every(finiteNumber)) return null;
  return { calories: nutrition.calories, proteinG: nutrition.proteinG, carbsG: nutrition.carbsG, fatG: nutrition.fatG, fiberG: nutrition.fiberG };
}

function mealPrefs(raw: unknown): MealPlanPrefs | null {
  if (!isRecord(raw) || !isOneOf(DIETS, raw.diet)) return null;
  const choices: MealPlanPrefs["choices"] = {};
  if (raw.choices != null) {
    if (!isRecord(raw.choices)) return null;
    for (const [slot, roles] of Object.entries(raw.choices)) {
      if (!isRecord(roles)) return null;
      const parsed: Partial<Record<MealRole, MealPlanChoice>> = {};
      for (const [role, choice] of Object.entries(roles)) {
        if (!isOneOf(MEAL_ROLES, role) || !isRecord(choice) || !validId(choice.foodId)) return null;
        if (choice.grams != null && !inRange(choice.grams, 0, 5000)) return null;
        parsed[role] = choice.grams == null ? { foodId: choice.foodId } : { foodId: choice.foodId, grams: choice.grams };
      }
      choices[slot] = parsed;
    }
  }
  if (raw.avoidFoodIds != null && !(Array.isArray(raw.avoidFoodIds) && raw.avoidFoodIds.every((id) => typeof id === "string"))) return null;
  return { diet: raw.diet, choices, ...(Array.isArray(raw.avoidFoodIds) ? { avoidFoodIds: raw.avoidFoodIds } : {}) };
}

function mealSlots(raw: unknown): MealSlot[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const slots: MealSlot[] = [];
  for (const slot of raw) {
    if (!isRecord(slot) || !validId(slot.id) || typeof slot.name !== "string" || typeof slot.minutes !== "number" || !Number.isInteger(slot.minutes)) return null;
    const minutes = slot.minutes;
    if (minutes < 0 || minutes >= 24 * 60) return null;
    slots.push({ id: slot.id, name: slot.name, minutes, ...(slot.archived === true ? { archived: true } : {}) });
  }
  return slots;
}

function asWorkouts(list: NormalizedWorkout[], raw: unknown): Workout[] {
  const created = new Map<string, number>();
  const names = new Map<string, string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isRecord(item) || typeof item.id !== "string") continue;
      if (finiteNumber(item.createdAt)) created.set(item.id, item.createdAt);
      if (typeof item.name === "string") names.set(item.id, item.name);
    }
  }
  return list.map((workout) => ({
    id: workout.id,
    name: names.get(workout.id) ?? "",
    type: workout.type,
    date: workout.date,
    durationMin: workout.durationMin ?? 0,
    notes: "",
    createdAt: created.get(workout.id) ?? 0,
    ...(workout.status ? { status: workout.status } : {}),
    exercises: workout.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      technique: exercise.technique,
      sets: exercise.sets.map((set) => ({ reps: set.reps, weightKg: set.loadKg, warmup: set.warmup, rir: set.rir ?? undefined, rpe: set.rpe ?? undefined })),
    })),
  }));
}

/**
 * The shared, deterministic view of one person that every workout sub-engine reads.
 * Built from the stored journal only; anything malformed is skipped and anything absent is reported as missing.
 */
export function buildWorkoutUserContext(journal: unknown, options: ContextOptions): ContextResult {
  if (isJournalEnvelope(journal)) return { ok: false, reason: "encrypted", issues: [{ path: "journal", code: "unknown_value", message: "The journal is encrypted on the device." }] };
  if (!isRecord(journal) || journal.schemaVersion !== 2 || !isRecord(journal.profile))
    return { ok: false, reason: "invalid_journal", issues: [{ path: "journal", code: "format", message: "Not an Ostin journal (schema version 2)." }] };
  const { asOf } = options;
  if (!isLocalDate(asOf)) return { ok: false, reason: "invalid_date", issues: [{ path: "asOf", code: "format", message: "asOf must be YYYY-MM-DD." }] };
  const historyDays = Math.min(MAX_HISTORY_DAYS, Math.max(1, Math.floor(options.historyDays ?? DEFAULT_HISTORY_DAYS)));

  const profile = journal.profile;
  const goal = isRecord(journal.goal) ? journal.goal : null;
  const plans = validPlans(journal.plans);
  const plan = activePlanOn(plans, asOf);
  const planGoal = plan && isRecord(plan.goal) ? (plan.goal as unknown as Record<string, unknown>) : null;
  const goalSource = goal ?? planGoal;

  const timezone = isTimeZone(profile.timezone) ? profile.timezone : null;
  const bodyWeightKg = latestWeightKg(journal.weights, asOf) ?? (plan && inRange(plan.bodyWeightKg, 20, 400) ? plan.bodyWeightKg : null);
  const injuries = pickList(INJURY_AREAS, profile.injuries);
  const conditions = pickList(HEALTH_CONDITIONS, profile.conditions);

  const injuryDay = Array.isArray(journal.dayOverrides) && journal.dayOverrides.some((o) => isRecord(o) && o.date === asOf && o.status === "injury");
  const onVacation =
    Array.isArray(journal.vacations) && journal.vacations.some((v) => isRecord(v) && isLocalDate(v.start) && isLocalDate(v.end) && v.start <= asOf && asOf <= v.end);

  const recovery = validRecovery(journal.recovery);
  const meals = validMeals(journal.meals);
  const sleepTarget: [number, number] = plan?.targets.sleepHours ?? [7, 9];
  const readinessResult = calculateReadiness(recovery, asOf, sleepTarget);
  const intake = calculateIntakeImpact(meals, plans, addDays(asOf, -7), addDays(asOf, -1));

  const read = readWorkouts(journal.workouts);
  const from = addDays(asOf, -(historyDays - 1));
  const futureWorkouts = read.workouts.filter((w) => w.date > asOf).length;
  const workouts = read.workouts.filter((w) => w.date >= from && w.date <= asOf);
  const earlier = read.workouts.filter((w) => w.date < from);
  const goalRecord = asGoal(goalSource);
  const session = programmeSession({
    goal: goalRecord,
    equipment: isOneOf(EQUIPMENT_ACCESS, profile.equipment) ? profile.equipment : null,
    sex: isOneOf(SEXES, profile.sex) ? profile.sex : null,
    injuries,
    conditions,
    planBodyKg: plan && inRange(plan.bodyWeightKg, 20, 400) ? plan.bodyWeightKg : null,
    workouts: asWorkouts(read.workouts.filter((workout) => workout.date <= asOf), journal.workouts),
    recovery,
    asOf,
  });
  const tests = strengthTests(goalSource?.strengthTests);
  const strengthOverall = tests && isOneOf(SEXES, profile.sex) && bodyWeightKg != null ? strengthProfile(tests, profile.sex, bodyWeightKg).overall : null;

  let working = 0;
  let withEffort = 0;
  let techniqueMarked = false;
  for (const w of workouts)
    for (const e of w.exercises) {
      if (e.technique) techniqueMarked = true;
      for (const s of workingSets(e)) {
        working += 1;
        if (s.rir != null || s.rpe != null) withEffort += 1;
      }
    }

  const ctxProfile: WorkoutUserContext["profile"] = {
    ageBand: ageBand(profile.age, profile.ageRecordedOn, asOf),
    ageYears: ageYears(profile.age, profile.ageRecordedOn, asOf),
    sex: isOneOf(SEXES, profile.sex) ? profile.sex : null,
    lifestyle: isOneOf(LIFESTYLES, profile.lifestyle) ? profile.lifestyle : null,
    targetWeightKg: goalSource && inRange(goalSource.targetWeightKg, 20, 400) ? goalSource.targetWeightKg : null,
    targetBodyFatPct: goalSource && inRange(goalSource.targetBodyFatPct, 2, 70) ? goalSource.targetBodyFatPct : null,
    heightCm: inRange(profile.heightCm, 50, 260) ? profile.heightCm : null,
    bodyWeightKg,
    unitSystem: profile.unitSystem === "imperial" ? "imperial" : "metric",
    experience: isOneOf(EXPERIENCE_LEVELS, goalSource?.experience) ? goalSource.experience : null,
    goal: isOneOf(GOAL_TYPES, goalSource?.type) ? goalSource.type : null,
    daysPerWeek: inRange(goalSource?.daysPerWeek, 1, 7) && Number.isInteger(goalSource.daysPerWeek) ? goalSource.daysPerWeek : null,
    sessionMinutes: inRange(goalSource?.sessionMinutes, 5, LIMITS.durationMinMax) ? goalSource.sessionMinutes : null,
    split: isOneOf(SPLITS, goalSource?.split) ? goalSource.split : null,
    trainingPlace: goalSource?.trainingPlace === "gym" || goalSource?.trainingPlace === "home" ? goalSource.trainingPlace : null,
    equipment: isOneOf(EQUIPMENT_ACCESS, profile.equipment) ? profile.equipment : null,
    strengthOverall,
  };

  const missing = new Set<MissingData>();
  if (!timezone) missing.add("timezone");
  if (!ctxProfile.ageBand) missing.add("age");
  if (!ctxProfile.sex) missing.add("sex");
  if (bodyWeightKg == null) missing.add("body_weight");
  if (!ctxProfile.experience) missing.add("experience");
  if (!ctxProfile.goal) missing.add("goal");
  if (!plan) missing.add("plan");
  if (!workouts.length) missing.add("history");
  if (working > 0 && withEffort === 0) missing.add("effort");
  if (workouts.length && !techniqueMarked) missing.add("technique");
  if (readinessResult.status === "unknown") missing.add("recovery");
  if (!intake.days.length) missing.add("nutrition");

  const warnings = read.warnings;
  const context: WorkoutUserContext = {
    contextVersion: CONTEXT_VERSION,
    asOf,
    timezone,
    profile: ctxProfile,
    constraints: {
      injuries,
      conditions,
      injuryDay,
      onVacation,
      avoidExerciseIds: [...healthConstraints(injuries, conditions).avoidIds].sort(),
    },
    session,
    mealPlan: mealPrefs(journal.mealPlan),
    mealSlots: mealSlots(journal.mealSlots),
    plan: plan
      ? {
          id: plan.id,
          version: plan.version,
          effectiveFrom: plan.effectiveFrom,
          energyAdjustmentKcal: plan.targets.energyAdjustment,
          inDeficit: plan.targets.energyAdjustment < 0,
          nutrition: nutritionOf(plan),
          bodyWeightKg: inRange(plan.bodyWeightKg, 20, 400) ? plan.bodyWeightKg : null,
        }
      : null,
    readiness: { status: readinessResult.status, signals: readinessResult.factors.filter((f) => f.load > 0).map((f) => f.label).sort(), summary: readinessResult.summary },
    nutrition: { loggedDays: intake.days.length, intakeRatio: intake.intakeRatio, lowFuel: intake.days.length ? intake.lowFuel : null, habit: eatingHabit(meals, plans, asOf) },
    history: { from, to: asOf, workouts, earlier },
    dataQuality: {
      missing: MISSING_DATA.filter((m) => missing.has(m)),
      rejectedWorkouts: read.rejected.length,
      futureWorkouts,
      workingSets: working,
      setsWithEffort: withEffort,
      effortCoverage: working ? Math.round((withEffort / working) * 1000) / 1000 : null,
      warningCount: warnings.length,
    },
  };
  return { ok: true, context, warnings };
}
