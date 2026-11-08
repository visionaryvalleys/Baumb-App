import { getExercise } from "@/lib/exercises";
import type { LocalDate, MuscleGroup, WorkoutType } from "@/lib/types";
import { WORKOUT_TYPES, isOneOf } from "./enums";
import { EFFORT_CONFLICT_TOLERANCE, LIMITS, isLocalDate, isOnStep, isTimeZone, rirToRpe } from "./units";

export interface Issue {
  /** Where the problem is, e.g. `workouts[3].exercises[0].sets[2].reps`. */
  path: string;
  code: "required" | "type" | "range" | "format" | "unknown_value" | "too_many" | "conflict";
  message: string;
}

/** Errors reject the value. Warnings keep it but lower how far an engine may trust it. */
export type Validated<T> = { ok: true; value: T; warnings: Issue[] } | { ok: false; issues: Issue[] };

export const valid = <T>(value: T, warnings: Issue[] = []): Validated<T> => ({ ok: true, value, warnings });
export const invalid = <T = never>(issues: Issue[]): Validated<T> => ({ ok: false, issues });

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function validId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= LIMITS.idMaxLength;
}

/** One logged set, in canonical units. */
export interface NormalizedSet {
  reps: number;
  loadKg: number;
  warmup: boolean;
  rir: number | null;
  rpe: number | null;
  /** Both effort values were given and disagree, so neither is trusted. */
  effortConflict: boolean;
}

export interface NormalizedExercise {
  exerciseId: string;
  /** False when the id is not in the shipped catalogue (an older or custom entry). */
  inCatalogue: boolean;
  primaryMuscle: MuscleGroup | null;
  technique: "clean" | "broken" | null;
  planned: { sets: number; repsMin: number; repsMax: number; loadKg: number | null; rpeTarget: number | null } | null;
  sets: NormalizedSet[];
}

export interface NormalizedWorkout {
  id: string;
  date: LocalDate;
  timezone: string | null;
  type: WorkoutType;
  durationMin: number | null;
  status: "completed" | "partial" | null;
  planDayId: string | null;
  exercises: NormalizedExercise[];
}

function effort(raw: unknown, min: number, max: number, path: string, issues: Issue[]): number | null {
  if (raw == null) return null;
  if (!finite(raw)) {
    issues.push({ path, code: "type", message: "Must be a number." });
    return null;
  }
  if (raw < min || raw > max || !isOnStep(raw, LIMITS.effortStep)) {
    issues.push({ path, code: "range", message: `Must be ${min}–${max} in steps of ${LIMITS.effortStep}.` });
    return null;
  }
  return raw;
}

export function validateSet(raw: unknown, path = "set"): Validated<NormalizedSet> {
  if (!isRecord(raw)) return invalid([{ path, code: "type", message: "A set must be an object." }]);
  const issues: Issue[] = [];
  const warnings: Issue[] = [];

  const reps = raw.reps;
  if (!finite(reps) || !Number.isInteger(reps)) issues.push({ path: `${path}.reps`, code: "type", message: "Reps must be a whole number." });
  else if (reps < 0 || reps > LIMITS.repsMax) issues.push({ path: `${path}.reps`, code: "range", message: `Reps must be 0–${LIMITS.repsMax}.` });

  const load = raw.weightKg;
  if (!finite(load)) issues.push({ path: `${path}.weightKg`, code: "type", message: "Load must be a number of kilograms." });
  else if (load < 0 || load > LIMITS.loadKgMax) issues.push({ path: `${path}.weightKg`, code: "range", message: `Load must be 0–${LIMITS.loadKgMax} kg.` });

  if (raw.unit != null && raw.unit !== "kg" && raw.unit !== "lb") issues.push({ path: `${path}.unit`, code: "unknown_value", message: "Unit must be kg or lb." });

  const effortIssues: Issue[] = [];
  const rir = effort(raw.rir, LIMITS.rirMin, LIMITS.rirMax, `${path}.rir`, effortIssues);
  const rpe = effort(raw.rpe, LIMITS.rpeMin, LIMITS.rpeMax, `${path}.rpe`, effortIssues);
  warnings.push(...effortIssues);

  if (issues.length) return invalid(issues);

  const mapped = rir != null ? rirToRpe(rir) : null;
  const effortConflict = rir != null && rpe != null && mapped != null && Math.abs(mapped - rpe) > EFFORT_CONFLICT_TOLERANCE;
  if (effortConflict) warnings.push({ path, code: "conflict", message: "RIR and RPE disagree; effort for this set is not trusted." });

  return valid(
    {
      reps: reps as number,
      loadKg: load as number,
      warmup: raw.warmup === true,
      rir: effortConflict ? null : rir,
      rpe: effortConflict ? null : rpe,
      effortConflict,
    },
    warnings,
  );
}

function plannedFrom(raw: unknown): NormalizedExercise["planned"] {
  if (!isRecord(raw)) return null;
  const { sets, repsMin, repsMax, weightKg, rpeTarget } = raw;
  if (!finite(sets) || !finite(repsMin) || !finite(repsMax) || sets < 0 || repsMin < 0 || repsMax < repsMin || repsMax > LIMITS.repsMax) return null;
  return {
    sets,
    repsMin,
    repsMax,
    loadKg: finite(weightKg) && weightKg >= 0 && weightKg <= LIMITS.loadKgMax ? weightKg : null,
    rpeTarget: finite(rpeTarget) && rpeTarget >= LIMITS.rpeMin && rpeTarget <= LIMITS.rpeMax ? rpeTarget : null,
  };
}

export function validateExercise(raw: unknown, path = "exercise"): Validated<NormalizedExercise> {
  if (!isRecord(raw)) return invalid([{ path, code: "type", message: "An exercise entry must be an object." }]);
  if (!validId(raw.exerciseId)) return invalid([{ path: `${path}.exerciseId`, code: "required", message: "Exercise id is required." }]);
  if (!Array.isArray(raw.sets)) return invalid([{ path: `${path}.sets`, code: "type", message: "Sets must be a list." }]);
  if (raw.sets.length > LIMITS.setsPerExerciseMax) return invalid([{ path: `${path}.sets`, code: "too_many", message: `At most ${LIMITS.setsPerExerciseMax} sets.` }]);

  const issues: Issue[] = [];
  const warnings: Issue[] = [];
  const sets: NormalizedSet[] = [];
  raw.sets.forEach((s, i) => {
    const r = validateSet(s, `${path}.sets[${i}]`);
    if (r.ok) {
      sets.push(r.value);
      warnings.push(...r.warnings);
    } else issues.push(...r.issues);
  });
  if (issues.length) return invalid(issues);

  const catalogue = getExercise(raw.exerciseId);
  if (!catalogue) warnings.push({ path: `${path}.exerciseId`, code: "unknown_value", message: "Not in the exercise catalogue." });
  const technique = raw.technique === "clean" || raw.technique === "broken" ? raw.technique : null;

  return valid(
    {
      exerciseId: raw.exerciseId,
      inCatalogue: Boolean(catalogue),
      primaryMuscle: catalogue?.muscle ?? null,
      technique,
      planned: plannedFrom(raw.planned),
      sets,
    },
    warnings,
  );
}

export function validateWorkout(raw: unknown, path = "workout"): Validated<NormalizedWorkout> {
  if (!isRecord(raw)) return invalid([{ path, code: "type", message: "A workout must be an object." }]);
  const issues: Issue[] = [];
  const warnings: Issue[] = [];

  if (!validId(raw.id)) issues.push({ path: `${path}.id`, code: "required", message: "Workout id is required." });
  if (!isLocalDate(raw.date)) issues.push({ path: `${path}.date`, code: "format", message: "Date must be YYYY-MM-DD." });
  if (!isOneOf(WORKOUT_TYPES, raw.type)) issues.push({ path: `${path}.type`, code: "unknown_value", message: "Unknown workout type." });
  if (!Array.isArray(raw.exercises)) issues.push({ path: `${path}.exercises`, code: "type", message: "Exercises must be a list." });
  else if (raw.exercises.length > LIMITS.exercisesPerWorkoutMax) issues.push({ path: `${path}.exercises`, code: "too_many", message: `At most ${LIMITS.exercisesPerWorkoutMax} exercises.` });
  if (issues.length) return invalid(issues);

  const exercises: NormalizedExercise[] = [];
  (raw.exercises as unknown[]).forEach((e, i) => {
    const r = validateExercise(e, `${path}.exercises[${i}]`);
    if (r.ok) {
      exercises.push(r.value);
      warnings.push(...r.warnings);
    } else issues.push(...r.issues);
  });
  if (issues.length) return invalid(issues);

  let timezone: string | null = null;
  if (isTimeZone(raw.timezone)) timezone = raw.timezone;
  else warnings.push({ path: `${path}.timezone`, code: raw.timezone == null ? "required" : "unknown_value", message: "No usable time zone on this workout." });

  let durationMin: number | null = null;
  if (finite(raw.durationMin) && raw.durationMin >= 0 && raw.durationMin <= LIMITS.durationMinMax) durationMin = raw.durationMin;
  else if (raw.durationMin != null) warnings.push({ path: `${path}.durationMin`, code: "range", message: `Duration must be 0–${LIMITS.durationMinMax} minutes.` });

  return valid(
    {
      id: raw.id as string,
      date: raw.date as LocalDate,
      timezone,
      type: raw.type as WorkoutType,
      durationMin,
      status: raw.status === "completed" || raw.status === "partial" ? raw.status : null,
      planDayId: validId(raw.planDayId) ? raw.planDayId : null,
      exercises,
    },
    warnings,
  );
}

export interface RejectedRecord {
  index: number;
  issues: Issue[];
}

export interface WorkoutReadResult {
  workouts: NormalizedWorkout[];
  /** Records that failed validation and were left out. They are counted, never repaired. */
  rejected: RejectedRecord[];
  warnings: Issue[];
}

/** Every valid workout in a journal's list, sorted by date then id. A bad record is skipped, not fatal. */
export function readWorkouts(raw: unknown): WorkoutReadResult {
  if (!Array.isArray(raw)) return { workouts: [], rejected: raw == null ? [] : [{ index: -1, issues: [{ path: "workouts", code: "type", message: "Workouts must be a list." }] }], warnings: [] };
  const list = raw.slice(0, LIMITS.workoutsPerJournalMax);
  const workouts: NormalizedWorkout[] = [];
  const rejected: RejectedRecord[] = [];
  const warnings: Issue[] = [];
  const seen = new Set<string>();
  list.forEach((w, index) => {
    const r = validateWorkout(w, `workouts[${index}]`);
    if (!r.ok) return rejected.push({ index, issues: r.issues });
    if (seen.has(r.value.id)) return rejected.push({ index, issues: [{ path: `workouts[${index}].id`, code: "conflict", message: "Duplicate workout id." }] });
    seen.add(r.value.id);
    workouts.push(r.value);
    warnings.push(...r.warnings);
  });
  workouts.sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.date < b.date ? -1 : 1));
  return { workouts, rejected, warnings };
}
