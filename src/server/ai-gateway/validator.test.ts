import { describe, expect, it } from "vitest";
import { fallbackExplanation, validateExplanation } from "./validator";

const ok = {
  status: "ok" as const,
  decision: { action: "increase_load", target_load_kg: 62.5, target_reps: [8, 12], sets: 3 },
  safety: { status: "clear" as const, reasonCodes: [] },
};
const blocked = { status: "blocked" as const, decision: null, safety: { status: "blocked" as const, reasonCodes: [] } };

const codes = (raw: unknown, output = ok) => {
  const r = validateExplanation(raw, output);
  return r.ok ? [] : r.issues.map((i) => i.message);
};

describe("validateExplanation", () => {
  it("accepts an explanation that repeats the engine's numbers", () => {
    const r = validateExplanation({ explanation: "You hit 12 reps on every set, so move to 62.5 kg for 3 sets of 8 to 12 reps.", follow_up_question: null }, ok);
    expect(r).toMatchObject({ ok: true, value: { followUpQuestion: null } });
  });

  it("rejects a load, rep or set figure the decision does not contain", () => {
    expect(codes({ explanation: "Go to 65 kg next time.", follow_up_question: null })[0]).toMatch(/65 kg/);
    expect(codes({ explanation: "Try 4 sets.", follow_up_question: null })[0]).toMatch(/4 sets/);
  });

  it("rejects banned claims", () => {
    expect(codes({ explanation: "As an AI, I think so.", follow_up_question: null })[0]).toMatch(/self_reference/);
    expect(codes({ explanation: "This is guaranteed to work.", follow_up_question: null })[0]).toMatch(/guarantee/);
    expect(codes({ explanation: "Some people use steroids for this.", follow_up_question: null })[0]).toMatch(/drugs/);
    expect(codes({ explanation: "You will gain 2 kg of muscle.", follow_up_question: null }).join()).toMatch(/muscle_promise/);
  });

  it("rejects progression talk when safety blocked the decision", () => {
    expect(codes({ explanation: "You could increase the weight anyway.", follow_up_question: null }, blocked as never)[0]).toMatch(/safety/);
    expect(codes({ explanation: "This is paused because of your saved shoulder injury.", follow_up_question: null }, blocked as never)).toEqual([]);
  });

  it("rejects malformed output", () => {
    expect(codes(null)).toHaveLength(1);
    expect(codes({ explanation: "", follow_up_question: null })[0]).toMatch(/Missing/);
    expect(codes({ explanation: "Fine.", follow_up_question: null, decision: { target_load_kg: 100 } })[0]).toMatch(/Unexpected/);
    expect(codes({ explanation: "x".repeat(901), follow_up_question: null })[0]).toMatch(/too long/);
  });
});

describe("fallbackExplanation", () => {
  it("explains from reason codes alone", () => {
    expect(fallbackExplanation({ status: "ok", reasonCodes: ["top_of_range", "effort_unknown"] }).explanation).toBe(
      "You reached the top of the rep range on every working set. Effort (RIR or RPE) wasn't logged, so the step is kept conservative.",
    );
    expect(fallbackExplanation({ status: "insufficient_data", reasonCodes: [] }).explanation).toBe("There isn't enough to go on yet.");
  });
});
