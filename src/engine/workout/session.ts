import { programmeDay, splitsForWeek } from "@/calculations/day-split";
import { buildSplitSession } from "@/calculations/workout";
import { startOfWeek } from "@/lib/date";
import type { EquipmentAccess, ExercisePrescription, Goal, Profile, RecoveryEntry, Workout } from "@/lib/types";

/**
 * The exercise list the home screen would show for `asOf`.
 * Same day count, saved routine, and split builder. An absent plan weight uses 75 kg, which is what that screen already does.
 */
export function programmeSession(input: {
  goal: Goal | null;
  equipment: EquipmentAccess | null;
  sex: Profile["sex"];
  injuries: Profile["injuries"];
  conditions: Profile["conditions"];
  planBodyKg: number | null;
  workouts: Workout[];
  recovery: RecoveryEntry[];
  asOf: string;
}): ExercisePrescription[] {
  const { goal } = input;
  if (!goal) return [];
  const days = goal.daysPerWeek;
  const splits = splitsForWeek(days, goal.daySplits);
  const workedBeforeToday =
    new Set(input.workouts.filter((workout) => workout.date >= startOfWeek(input.asOf) && workout.date < input.asOf).map((workout) => workout.date)).size +
    new Set(input.workouts.filter((workout) => workout.date === input.asOf && workout.status === "completed").map((workout) => workout.name)).size;
  const day = programmeDay(workedBeforeToday, days);
  const splitId = splits[day - 1] ?? splits[0];
  const saved = goal.dayRoutines?.[day - 1];
  if (saved && saved.splitId === splitId && saved.exercises.length > 0) return saved.exercises;
  const access = goal.trainingPlace === "home" ? "bodyweight" : goal.trainingPlace === "gym" ? "full_gym" : input.equipment;
  if (!access) return [];
  return buildSplitSession(splitId, goal, access, goal.sessionMinutes, {
    sex: input.sex,
    weightKg: input.planBodyKg ?? 75,
    injuries: input.injuries,
    conditions: input.conditions,
    workouts: input.workouts,
    recovery: input.recovery,
    today: input.asOf,
  });
}
