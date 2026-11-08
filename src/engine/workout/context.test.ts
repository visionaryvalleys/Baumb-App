import { describe, expect, it } from "vitest";
import { testGoal, testPlan, testState } from "@/calculations/test-helpers";
import { buildWorkoutUserContext, contextDateFor, workingSets } from "./context";
import { hashInput } from "./contract";
import { BENCH_SETS, testWorkout } from "./test-fixtures";

const ASOF = "2026-11-05";

function journal(extra: Record<string, unknown> = {}) {
  return JSON.parse(JSON.stringify(testState({ goal: testGoal(), workouts: [testWorkout("w1", "2026-11-03", BENCH_SETS)], ...extra }))) as Record<string, unknown>;
}

function build(j: unknown, historyDays?: number) {
  const r = buildWorkoutUserContext(j, { asOf: ASOF, historyDays });
  if (!r.ok) throw new Error(r.reason);
  return r.context;
}

describe("buildWorkoutUserContext", () => {
  it("refuses an encrypted journal, a non-journal and a bad date", () => {
    const envelope = { baumbEnc: 1, kdf: "argon2id", salt: "s", t: 3, m: 65536, p: 1, nonce: "n", ciphertext: "c" };
    expect(buildWorkoutUserContext(envelope, { asOf: ASOF })).toMatchObject({ ok: false, reason: "encrypted" });
    expect(buildWorkoutUserContext({ schemaVersion: 1, profile: {} }, { asOf: ASOF })).toMatchObject({ ok: false, reason: "invalid_journal" });
    expect(buildWorkoutUserContext(journal(), { asOf: "5 Nov" })).toMatchObject({ ok: false, reason: "invalid_date" });
  });

  it("derives the profile as bands and categories, not raw personal data", () => {
    const c = build(journal());
    expect(c.profile).toMatchObject({ ageBand: "30_39", sex: "male", heightCm: 178, experience: "intermediate", goal: "fat_loss", daysPerWeek: 4, sessionMinutes: 60 });
    expect(c.profile).not.toHaveProperty("firstName");
    expect(c.timezone).toBe("UTC");
  });

  it("counts working sets only and measures how much effort was logged", () => {
    const c = build(journal());
    expect(c.history.workouts).toHaveLength(1);
    expect(workingSets(c.history.workouts[0].exercises[0])).toHaveLength(2);
    expect(c.dataQuality).toMatchObject({ workingSets: 2, setsWithEffort: 1, effortCoverage: 0.5 });
    expect(c.dataQuality.missing).not.toContain("effort");
  });

  it("reports missing data instead of inventing it", () => {
    const c = build(journal({ workouts: [testWorkout("w1", "2026-11-03", [{ reps: 10, weightKg: 60 }])] }));
    expect(c.dataQuality.missing).toEqual(expect.arrayContaining(["plan", "effort", "technique", "recovery", "nutrition", "body_weight"]));
    expect(c.nutrition.lowFuel).toBeNull();
    expect(c.readiness.status).toBe("unknown");
  });

  it("keeps the history window, leaves out future sessions, and counts rejected records", () => {
    const c = build(
      journal({
        workouts: [testWorkout("old", "2026-07-01", BENCH_SETS), testWorkout("w1", "2026-11-03", BENCH_SETS), testWorkout("future", "2026-11-09", BENCH_SETS), { id: "broken" }],
      }),
      30,
    );
    expect(c.history.workouts.map((w) => w.id)).toEqual(["w1"]);
    expect(c.history.from).toBe("2026-10-07");
    expect(c.dataQuality).toMatchObject({ futureWorkouts: 1, rejectedWorkouts: 1 });
  });

  it("turns saved injuries, conditions and injury days into constraints", () => {
    const j = journal({ dayOverrides: [{ date: ASOF, status: "injury", note: "" }] });
    (j.profile as Record<string, unknown>).injuries = ["shoulder", "none", "elbow"];
    (j.profile as Record<string, unknown>).conditions = ["blood_pressure"];
    const c = build(j);
    expect(c.constraints.injuries).toEqual(["shoulder"]);
    expect(c.constraints.conditions).toEqual(["blood_pressure"]);
    expect(c.constraints.injuryDay).toBe(true);
    expect(c.constraints.avoidExerciseIds).toContain("bench-press");
    expect(c.constraints.avoidExerciseIds).toEqual([...c.constraints.avoidExerciseIds].sort());
  });

  it("reads the plan active on the date", () => {
    const c = build(journal({ plans: [testPlan("2026-10-01")] }));
    expect(c.plan).toMatchObject({ id: "plan-1", version: 1, inDeficit: true });
    expect(c.dataQuality.missing).not.toContain("plan");
    expect(c.profile.bodyWeightKg).toBe(85);
  });

  it("is deterministic: the same journal in any order gives the same context and hash", () => {
    const a = journal({ workouts: [testWorkout("w2", "2026-11-04", BENCH_SETS), testWorkout("w1", "2026-11-03", BENCH_SETS)] });
    const b = journal({ workouts: [testWorkout("w1", "2026-11-03", BENCH_SETS), testWorkout("w2", "2026-11-04", BENCH_SETS)] });
    expect(build(a)).toEqual(build(b));
    expect(hashInput(build(a))).toBe(hashInput(build(b)));
  });
});

describe("contextDateFor", () => {
  it("uses the journal's zone, or UTC without one", () => {
    const now = Date.UTC(2026, 10, 4, 20, 0);
    expect(contextDateFor({ profile: { timezone: "Asia/Kolkata" } }, now)).toBe("2026-11-05");
    expect(contextDateFor({ profile: {} }, now)).toBe("2026-11-04");
  });
});
