import { describe, expect, it } from "vitest";
import type { WorkoutPlan } from "@/lib/types";
import { describeProgramme } from "./programme";

const plan: WorkoutPlan = {
  split: "Full body",
  progression: "Add a rep before adding load.",
  notes: [],
  days: [
    {
      id: "day-1",
      name: "Full body A",
      focus: "Full",
      weekday: 0,
      type: "strength",
      estimatedMinutes: 45,
      exercises: [{ exerciseId: "missing-exercise", sets: 3, repsMin: 6, repsMax: 10, restSec: 120, rpeTarget: 8 }],
    },
  ],
};

describe("programme review", () => {
  it("keeps the session the rules produced and does not invent an exercise name", () => {
    const described = describeProgramme(plan, [{ message: "Keep the first session easy." }]);
    expect(described.sessions).toEqual([{ order: 1, name: "Full body A", minutes: 45, exercises: ["missing-exercise"] }]);
    expect(described.explanation).toBe("Keep the first session easy.");
  });
});