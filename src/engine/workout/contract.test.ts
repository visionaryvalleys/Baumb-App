import { describe, expect, it } from "vitest";
import { testGoal, testState } from "@/calculations/test-helpers";
import { buildWorkoutUserContext } from "./context";
import { type SubEngine, canonicalJson, createEngineRegistry, hashInput, runEngine } from "./contract";
import { BENCH_SETS, stubEngine, testWorkout } from "./test-fixtures";

const NOW = Date.UTC(2026, 10, 5, 6, 0);

function context(injuries: string[] = []) {
  const state = JSON.parse(JSON.stringify(testState({ goal: testGoal(), workouts: [testWorkout("w1", "2026-11-03", BENCH_SETS)] })));
  state.profile.injuries = injuries;
  const r = buildWorkoutUserContext(state, { asOf: "2026-11-05" });
  if (!r.ok) throw new Error(r.reason);
  return r.context;
}

describe("canonicalJson", () => {
  it("sorts keys at every level so equal values hash equally", () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[1,{"y":2,"z":1}]},"b":1}');
    expect(hashInput({ a: 1, b: 2 })).toBe(hashInput({ b: 2, a: 1 }));
    expect(hashInput({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses values that have no stable JSON form", () => {
    expect(() => canonicalJson(Number.NaN)).toThrow();
    expect(() => canonicalJson(undefined)).toThrow();
    expect(canonicalJson({ a: undefined, b: 1 })).toBe('{"b":1}');
  });
});

describe("runEngine", () => {
  it("stamps versions, the input hash and expiry, and sorts reason codes", () => {
    const r = runEngine(stubEngine, context(), { exerciseId: "bench-press" }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ engine: "progression", engineVersion: 1, ruleVersion: 1, contextVersion: 2, evaluatedAt: NOW, expiresAt: NOW + 86_400_000, status: "ok" });
    expect(r.value.reasonCodes).toEqual(["effort_unknown", "top_of_range"]);
    expect(r.value.inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gives the same hash for the same input and a different one when the input changes", () => {
    const a = runEngine(stubEngine, context(), { exerciseId: "bench-press" }, NOW);
    const b = runEngine(stubEngine, context(), { exerciseId: "bench-press" }, NOW + 5_000);
    const c = runEngine(stubEngine, context(), { exerciseId: "db-row" }, NOW);
    expect(a.ok && b.ok && a.value.inputHash === b.value.inputHash).toBe(true);
    expect(a.ok && c.ok && a.value.inputHash !== c.value.inputHash).toBe(true);
  });

  it("lets safety block the result", () => {
    const r = runEngine(stubEngine, context(["shoulder"]), { exerciseId: "bench-press" }, NOW);
    expect(r.ok && r.value).toMatchObject({ status: "blocked", decision: null, safety: { status: "blocked" } });
  });

  it("rejects a bad payload before the engine runs", () => {
    const r = runEngine(stubEngine, context(), { exercise: "bench-press" }, NOW);
    expect(r.ok).toBe(false);
  });

  it("refuses an output that breaks the shared rules", () => {
    const unsafe: SubEngine<unknown, unknown> = {
      ...(stubEngine as unknown as SubEngine<unknown, unknown>),
      validatePayload: (raw) => ({ ok: true, value: raw, warnings: [] }),
      evaluate: () => ({
        status: "ok",
        decision: { action: "increase_load" },
        subject: null,
        reasonCodes: [],
        confidence: { level: "high", reasons: [], toImprove: [] },
        missingData: [],
        safety: { status: "blocked", reasonCodes: ["safety_red_flag"] },
      }),
    };
    const empty: SubEngine<unknown, unknown> = { ...unsafe, evaluate: () => ({ ...unsafe.evaluate({} as never), decision: null, safety: { status: "clear", reasonCodes: [] } }) };
    expect(runEngine(unsafe, context(), {}, NOW)).toMatchObject({ ok: false, issues: [{ path: "status" }] });
    expect(runEngine(empty, context(), {}, NOW)).toMatchObject({ ok: false, issues: [{ path: "decision" }] });
  });

  it("reports an engine crash instead of throwing", () => {
    const crashing: SubEngine<unknown, unknown> = {
      ...(stubEngine as unknown as SubEngine<unknown, unknown>),
      validatePayload: (raw) => ({ ok: true, value: raw, warnings: [] }),
      evaluate: () => {
        throw new Error("boom");
      },
    };
    expect(runEngine(crashing, context(), {}, NOW)).toMatchObject({ ok: false, issues: [{ path: "engine" }] });
  });
});

describe("createEngineRegistry", () => {
  it("finds registered engines and nothing else", () => {
    const registry = createEngineRegistry([stubEngine as never]);
    expect(registry.get("progression")).toBe(stubEngine);
    expect(registry.get("exercise")).toBeUndefined();
    expect(registry.get("anything")).toBeUndefined();
    expect(registry.ids()).toEqual(["progression"]);
  });

  it("rejects unknown ids, duplicates and bad versions", () => {
    expect(() => createEngineRegistry([{ ...stubEngine, id: "magic" } as never])).toThrow(/Unknown engine/);
    expect(() => createEngineRegistry([stubEngine as never, stubEngine as never])).toThrow(/twice/);
    expect(() => createEngineRegistry([{ ...stubEngine, version: 0 } as never])).toThrow(/versions/);
  });
});
