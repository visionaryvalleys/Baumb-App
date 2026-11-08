import type { ProgressionAction } from "@/calculations/workout";
import type { Confidence, EquipmentAccess, Experience, GoalType, HealthCondition, InjuryArea, Sex, SplitPreference, WorkoutType } from "@/lib/types";

/** Sub-engines that can run on the shared foundation. An id is reserved here before its engine exists. */
export const ENGINE_IDS = [
  "classification",
  "planning",
  "exercise",
  "prescription",
  "progression",
  "volume",
  "recovery",
  "adaptation",
  "performance",
  "nutrition_energy",
  "nutrition_adjustment",
  "meal_plan",
] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

/** What an engine concluded. `ok` carries a decision; the others explain why there is none, or only a conservative one. */
export const ENGINE_STATUSES = ["ok", "insufficient_data", "blocked", "unavailable"] as const;
export type EngineStatus = (typeof ENGINE_STATUSES)[number];

/** One primary action per decision. */
export const DECISION_ACTIONS = [
  "increase_reps",
  "increase_load",
  "maintain",
  "collect_data",
  "adjust_sets",
  "reduce_load",
  "reduce_volume",
  "substitute",
  "ask_question",
  "stop_and_refer",
] as const;
export type DecisionAction = (typeof DECISION_ACTIONS)[number];

const FROM_PROGRESSION: Record<ProgressionAction, DecisionAction> = {
  start: "collect_data",
  increase_load: "increase_load",
  increase_reps: "increase_reps",
  hold: "maintain",
  deload: "reduce_load",
};

/** Maps the existing `suggestNextLoad` action onto the shared action vocabulary. */
export function fromProgressionAction(action: ProgressionAction): DecisionAction {
  return FROM_PROGRESSION[action];
}

export const SAFETY_STATUSES = ["clear", "caution", "blocked", "refer"] as const;
export type SafetyStatus = (typeof SAFETY_STATUSES)[number];

/** Machine-readable reasons. Engines explain with these; wording for people is produced later from them. */
export const REASON_CODES = [
  "safety_red_flag",
  "injury_restriction",
  "condition_restriction",
  "injury_day",
  "on_vacation",
  "no_history",
  "insufficient_history",
  "effort_unknown",
  "effort_conflict",
  "data_quality_low",
  "variant_changed",
  "returning_after_break",
  "low_readiness",
  "volume_spike",
  "low_fuel",
  "calorie_deficit",
  "top_of_range",
  "within_range",
  "below_range",
  "technique_broken",
  "stall_detected",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** Inputs a decision would have used but could not find. Missing is never treated as zero. */
export const MISSING_DATA = ["timezone", "age", "sex", "body_weight", "experience", "goal", "plan", "history", "effort", "technique", "recovery", "nutrition"] as const;
export type MissingData = (typeof MISSING_DATA)[number];

export const AGE_BANDS = ["under_18", "18_29", "30_39", "40_49", "50_59", "60_plus"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const CONFIDENCE_LEVELS = ["low", "moderate", "high"] as const satisfies readonly Confidence[];

export const WORKOUT_TYPES = ["strength", "cardio", "hiit", "mobility", "sport"] as const satisfies readonly WorkoutType[];
export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const satisfies readonly Experience[];
export const GOAL_TYPES = ["athletic", "lean", "bodybuilding", "strength", "fat_loss", "muscle_gain", "general", "recomposition"] as const satisfies readonly GoalType[];
export const SPLITS = ["auto", "full_body", "upper_lower", "ppl", "body_part"] as const satisfies readonly SplitPreference[];
export const EQUIPMENT_ACCESS = ["full_gym", "dumbbells", "bodyweight"] as const satisfies readonly EquipmentAccess[];
export const SEXES = ["male", "female"] as const satisfies readonly Sex[];
export const INJURY_AREAS = ["knee", "back", "shoulder", "wrist", "ankle", "hip"] as const satisfies readonly Exclude<InjuryArea, "none">[];
export const HEALTH_CONDITIONS = ["diabetes", "blood_pressure", "heart", "thyroid", "asthma"] as const satisfies readonly Exclude<HealthCondition, "none">[];

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}
