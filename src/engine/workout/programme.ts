import { getExercise } from "@/lib/exercises";
import type { WorkoutPlan } from "@/lib/types";

export interface ProgrammeSessionView {
  order: number;
  name: string;
  minutes: number;
  exercises: string[];
}

/** Turns a plan the training rules already produced into the review shown on the plan screen. */
export function describeProgramme(plan: WorkoutPlan, flags: { message: string }[]): { sessions: ProgrammeSessionView[]; warnings: string[]; explanation: string } {
  const sessions = plan.days.map((day, index) => ({
    order: index + 1,
    name: day.name,
    minutes: day.estimatedMinutes,
    exercises: day.exercises.map((item) => getExercise(item.exerciseId)?.name ?? item.exerciseId),
  }));
  const warnings = flags.map((flag) => flag.message);
  return { sessions, warnings, explanation: warnings[0] ?? plan.progression };
}
