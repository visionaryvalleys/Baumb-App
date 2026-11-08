import { fromDisplayWeight } from "@/lib/units";
import type { LocalDate, Unit } from "@/lib/types";

/**
 * Canonical units for every workout sub-engine:
 * load in kilograms, repetitions as whole numbers, durations and rest in seconds,
 * dates as the user's local YYYY-MM-DD, instants as UTC epoch milliseconds, zones as IANA names.
 */
export const LOAD_UNIT = "kg" as const;

/** Bounds a value must sit inside to be accepted. Anything outside is rejected, never clamped. */
export const LIMITS = {
  repsMax: 100,
  loadKgMax: 1000,
  rirMin: 0,
  rirMax: 10,
  rpeMin: 1,
  rpeMax: 10,
  /** RIR and RPE are recorded in whole or half steps. */
  effortStep: 0.5,
  durationMinMax: 600,
  restSecMax: 3600,
  setsPerExerciseMax: 30,
  exercisesPerWorkoutMax: 40,
  workoutsPerJournalMax: 10_000,
  idMaxLength: 100,
} as const;

/** RPE and RIR disagree by more than this and the set's effort is treated as unreliable. */
export const EFFORT_CONFLICT_TOLERANCE = 1;

/** Load entered in `unit`, as kilograms. */
export function toKg(value: number, unit: Unit): number {
  return fromDisplayWeight(value, unit);
}

/** Rounds a load to the nearest available increment, in kilograms. */
export function roundLoadKg(kg: number, incrementKg: number): number {
  if (!(incrementKg > 0)) return kg;
  return Math.round(Math.round(kg / incrementKg) * incrementKg * 1000) / 1000;
}

/** RIR 0 ≈ RPE 10, RIR 4 ≈ RPE 6. Approximate and user-dependent; null outside the mapped range. */
export function rirToRpe(rir: number): number | null {
  if (!(rir >= LIMITS.rirMin && rir <= LIMITS.rirMax)) return null;
  const rpe = 10 - rir;
  return rpe >= LIMITS.rpeMin && rpe <= LIMITS.rpeMax ? rpe : null;
}

export function rpeToRir(rpe: number): number | null {
  if (!(rpe >= LIMITS.rpeMin && rpe <= LIMITS.rpeMax)) return null;
  const rir = 10 - rpe;
  return rir >= LIMITS.rirMin && rir <= LIMITS.rirMax ? rir : null;
}

export function isOnStep(value: number, step: number): boolean {
  return Number.isFinite(value) && Math.abs(value / step - Math.round(value / step)) < 1e-9;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date written as YYYY-MM-DD. */
export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

const zones = new Map<string, boolean>();

/** An IANA time zone this runtime recognises. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  let known = zones.get(value);
  if (known === undefined) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value });
      known = true;
    } catch {
      known = false;
    }
    zones.set(value, known);
  }
  return known;
}
