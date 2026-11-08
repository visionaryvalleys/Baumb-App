import { describe, expect, it } from "vitest";
import { testGoal, testState } from "@/calculations/test-helpers";
import { buildWorkoutUserContext } from "./context";
import { runEngine } from "./contract";
import { allowedFrom, canTransition, idempotencyKey, isExpired, isTerminal, newDecisionRecord, validateStatusUpdate } from "./decision-history";
import { BENCH_SETS, stubEngine, testWorkout } from "./test-fixtures";

const NOW = Date.UTC(2026, 10, 5, 6, 0);

function evaluated() {
  const state = JSON.parse(JSON.stringify(testState({ goal: testGoal(), workouts: [testWorkout("w1", "2026-11-03", BENCH_SETS)] })));
  const built = buildWorkoutUserContext(state, { asOf: "2026-11-05" });
  if (!built.ok) throw new Error(built.reason);
  const run = runEngine(stubEngine, built.context, { exerciseId: "bench-press" }, NOW);
  if (!run.ok) throw new Error("engine failed");
  return { context: built.context, output: run.value };
}

describe("decision lifecycle", () => {
  it("allows only forward transitions", () => {
    expect(canTransition("proposed", "accepted")).toBe(true);
    expect(canTransition("accepted", "completed")).toBe(true);
    expect(canTransition("rejected", "accepted")).toBe(false);
    expect(canTransition("completed", "proposed")).toBe(false);
    expect(allowedFrom("completed")).toEqual(["accepted", "edited"]);
    expect(isTerminal("superseded")).toBe(true);
    expect(isTerminal("accepted")).toBe(false);
  });

  it("expires only open proposals", () => {
    expect(isExpired({ status: "proposed", expiresAt: NOW }, NOW)).toBe(true);
    expect(isExpired({ status: "proposed", expiresAt: NOW + 1 }, NOW)).toBe(false);
    expect(isExpired({ status: "accepted", expiresAt: NOW }, NOW)).toBe(false);
    expect(isExpired({ status: "proposed", expiresAt: null }, NOW)).toBe(false);
  });
});

describe("decision records", () => {
  it("keys a decision by engine, versions and input hash", () => {
    const { output } = evaluated();
    expect(idempotencyKey(output)).toBe(`progression:v1:r1:${output.inputHash}`);
  });

  it("starts as a proposal and keeps a reduced snapshot of the input", () => {
    const { context, output } = evaluated();
    const record = newDecisionRecord("d1", output, context, 7);
    expect(record).toMatchObject({ id: "d1", status: "proposed", journalRevision: 7, subject: "exercise:bench-press", createdAt: NOW, expiresAt: NOW + 86_400_000 });
    expect(record.inputSnapshot.history).toEqual({ from: context.history.from, to: "2026-11-05", workoutIds: ["w1"] });
    expect(JSON.stringify(record.inputSnapshot)).not.toContain("private note");
    expect(record.inputSnapshot).not.toHaveProperty("history.workouts");
  });
});

describe("validateStatusUpdate", () => {
  it("accepts a user status with a trimmed note", () => {
    expect(validateStatusUpdate({ status: "edited", note: "  went 60 kg  " })).toEqual({ ok: true, value: { status: "edited", note: "went 60 kg" }, warnings: [] });
    expect(validateStatusUpdate({ status: "accepted" })).toMatchObject({ ok: true, value: { note: null } });
  });

  it("refuses system statuses, unknown statuses and long notes", () => {
    expect(validateStatusUpdate({ status: "superseded" }).ok).toBe(false);
    expect(validateStatusUpdate({ status: "expired" }).ok).toBe(false);
    expect(validateStatusUpdate({ status: "done" }).ok).toBe(false);
    expect(validateStatusUpdate({ status: "accepted", note: "x".repeat(501) }).ok).toBe(false);
    expect(validateStatusUpdate(null).ok).toBe(false);
  });
});
