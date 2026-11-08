import { describe, expect, it } from "vitest";
import { testWorkout } from "./test-fixtures";
import { readWorkouts, validateExercise, validateSet, validateWorkout } from "./validation";

describe("validateSet", () => {
  it("normalises a valid set", () => {
    const r = validateSet({ reps: 10, weightKg: 60, rir: 2 });
    expect(r).toEqual({ ok: true, value: { reps: 10, loadKg: 60, warmup: false, rir: 2, rpe: null, effortConflict: false }, warnings: [] });
  });

  it.each([
    [{ reps: -1, weightKg: 60 }, "set.reps"],
    [{ reps: 8.5, weightKg: 60 }, "set.reps"],
    [{ reps: 101, weightKg: 60 }, "set.reps"],
    [{ reps: 8, weightKg: 1001 }, "set.weightKg"],
    [{ reps: 8, weightKg: "60" }, "set.weightKg"],
    [{ reps: 8, weightKg: 60, unit: "st" }, "set.unit"],
  ])("rejects %j", (raw, path) => {
    const r = validateSet(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].path).toBe(path);
  });

  it("drops an out-of-range effort value with a warning instead of rejecting the set", () => {
    const r = validateSet({ reps: 8, weightKg: 60, rir: 11, rpe: 7.25 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.rir).toBeNull();
      expect(r.value.rpe).toBeNull();
      expect(r.warnings.map((w) => w.path)).toEqual(["set.rir", "set.rpe"]);
    }
  });

  it("distrusts RIR and RPE that disagree", () => {
    const r = validateSet({ reps: 8, weightKg: 60, rir: 0, rpe: 6 });
    expect(r.ok && r.value).toMatchObject({ rir: null, rpe: null, effortConflict: true });
  });
});

describe("validateExercise", () => {
  it("keeps an id outside the catalogue but says so", () => {
    const r = validateExercise({ exerciseId: "custom-thing", sets: [{ reps: 5, weightKg: 10 }] });
    expect(r.ok && r.value.inCatalogue).toBe(false);
    expect(r.ok && r.warnings[0].code).toBe("unknown_value");
  });

  it("takes the primary muscle from the catalogue, not the log", () => {
    const r = validateExercise({ exerciseId: "bench-press", primaryMuscle: "legs", sets: [] });
    expect(r.ok && r.value.primaryMuscle).toBe("chest");
  });

  it("refuses an implausible number of sets", () => {
    expect(validateExercise({ exerciseId: "bench-press", sets: Array.from({ length: 31 }, () => ({ reps: 1, weightKg: 1 })) }).ok).toBe(false);
  });
});

describe("validateWorkout", () => {
  it("accepts a stored workout and leaves out free-text notes", () => {
    const r = validateWorkout(testWorkout("w1", "2026-11-01", [{ reps: 10, weightKg: 60 }]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).not.toHaveProperty("notes");
      expect(r.value.timezone).toBe("UTC");
    }
  });

  it("warns, but keeps the workout, when the zone is missing", () => {
    const r = validateWorkout({ ...testWorkout("w1", "2026-11-01", []), timezone: undefined });
    expect(r.ok && r.value.timezone).toBeNull();
    expect(r.ok && r.warnings.some((w) => w.path === "workout.timezone")).toBe(true);
  });

  it("rejects a bad date or type", () => {
    expect(validateWorkout({ ...testWorkout("w1", "2026-11-01", []), date: "01/11/2026" }).ok).toBe(false);
    expect(validateWorkout({ ...testWorkout("w1", "2026-11-01", []), type: "yoga" }).ok).toBe(false);
  });
});

describe("readWorkouts", () => {
  it("sorts by date then id, skips bad and duplicate records, and counts them", () => {
    const r = readWorkouts([
      testWorkout("b", "2026-11-02", []),
      testWorkout("a", "2026-11-02", []),
      testWorkout("c", "2026-11-01", []),
      { id: "bad" },
      testWorkout("a", "2026-11-03", []),
    ]);
    expect(r.workouts.map((w) => w.id)).toEqual(["c", "a", "b"]);
    expect(r.rejected.map((x) => x.index)).toEqual([3, 4]);
  });

  it("treats a missing list as empty and a non-list as rejected", () => {
    expect(readWorkouts(undefined)).toEqual({ workouts: [], rejected: [], warnings: [] });
    expect(readWorkouts("nope").rejected).toHaveLength(1);
  });
});
