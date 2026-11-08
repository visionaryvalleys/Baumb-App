import type { Workout, WorkoutSet } from "@/lib/types";
import { type SubEngine, invalid, isRecord, valid } from "./index";

export function testWorkout(id: string, date: string, sets: WorkoutSet[], exerciseId = "bench-press", extra: Partial<Workout> = {}): Workout {
  return {
    id,
    name: "Push",
    type: "strength",
    date,
    durationMin: 60,
    exercises: [{ exerciseId, sets, planned: { sets: 3, repsMin: 8, repsMax: 12, weightKg: 60, restSec: 120, rpeTarget: 8 } }],
    notes: "private note",
    createdAt: 0,
    timezone: "UTC",
    status: "completed",
    ...extra,
  };
}

export const BENCH_SETS: WorkoutSet[] = [
  { reps: 8, weightKg: 30, warmup: true },
  { reps: 12, weightKg: 60, rir: 2 },
  { reps: 12, weightKg: 60 },
];

export interface StubDecision {
  action: "increase_load" | "maintain";
  target_load_kg: number;
  target_reps: [number, number];
  sets: number;
}

/** A tiny engine for tests: blocks an exercise the saved constraints rule out, otherwise proposes +2.5 kg. */
export const stubEngine: SubEngine<{ exerciseId: string }, StubDecision> = {
  id: "progression",
  version: 1,
  ruleVersion: 1,
  ttlMs: 86_400_000,
  validatePayload: (raw) =>
    isRecord(raw) && typeof raw.exerciseId === "string" ? valid({ exerciseId: raw.exerciseId }) : invalid([{ path: "exerciseId", code: "required", message: "exerciseId is required." }]),
  evaluate: ({ context, payload }) => {
    if (context.constraints.avoidExerciseIds.includes(payload.exerciseId))
      return {
        status: "blocked",
        decision: null,
        subject: `exercise:${payload.exerciseId}`,
        reasonCodes: ["injury_restriction"],
        confidence: { level: "high", reasons: [], toImprove: [] },
        missingData: [],
        safety: { status: "blocked", reasonCodes: ["injury_restriction"] },
      };
    return {
      status: "ok",
      decision: { action: "increase_load", target_load_kg: 62.5, target_reps: [8, 12], sets: 3 },
      subject: `exercise:${payload.exerciseId}`,
      reasonCodes: ["top_of_range", "effort_unknown", "top_of_range"],
      confidence: { level: "moderate", reasons: ["effort_unknown"], toImprove: ["effort"] },
      missingData: [...context.dataQuality.missing],
      safety: { status: "clear", reasonCodes: [] },
    };
  },
};
