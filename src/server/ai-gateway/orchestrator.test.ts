import { describe, expect, it, vi } from "vitest";
import { testGoal, testState } from "@/calculations/test-helpers";
import { createEngineRegistry } from "@/engine/workout";
import { BENCH_SETS, stubEngine, testWorkout } from "@/engine/workout/test-fixtures";
import { type LoadedContext, prepareContext } from "./context";
import { type AuditEvent, type GatewayModel, GatewayError, type OrchestratorDeps, orchestrate } from "./orchestrator";
import { type GatewayRequest, validateGatewayRequest } from "./request";
import { gatewayStatus } from "./status";

const NOW = Date.UTC(2026, 10, 5, 6, 0);
const USER = { id: "user-1" };

function journal(injuries: string[] = []) {
  const state = JSON.parse(JSON.stringify(testState({ goal: testGoal(), workouts: [testWorkout("w1", "2026-11-03", BENCH_SETS)] })));
  state.profile.injuries = injuries;
  return state;
}

function request(raw: unknown): GatewayRequest {
  const r = validateGatewayRequest(raw);
  if (!r.ok) throw new Error(r.issues[0].message);
  return r.value;
}

const recommend = request({ request_type: "workout_recommendation", context: { exercise_id: "bench-press" }, message: "Should I increase my weight?" });

function setup(opts: { journal?: unknown; consent?: boolean; model?: GatewayModel | null; engines?: boolean } = {}) {
  const audits: AuditEvent[] = [];
  const loadContext = vi.fn(async (_userId: string, req: GatewayRequest, now: number): Promise<LoadedContext> => prepareContext(opts.journal === undefined ? journal() : opts.journal, 3, opts.consent ?? true, req, now));
  const deps: OrchestratorDeps = {
    registry: createEngineRegistry(opts.engines === false ? [] : [stubEngine as never]),
    loadContext,
    model: opts.model === undefined ? null : opts.model,
    audit: (e) => audits.push(e),
    newId: () => "req-1",
    now: () => NOW,
  };
  return { deps, audits, loadContext };
}

function modelReturning(value: unknown) {
  const json = vi.fn<(input: { prompt: string }, caller: { userId: string; aiConsent: boolean }) => Promise<{ value: unknown; provider: "gemini"; model: string; failedOver: [] }>>(async () => ({
    value,
    provider: "gemini",
    model: "gemini-test",
    failedOver: [],
  }));
  return { available: () => true, json: json as unknown as GatewayModel["json"] & typeof json };
}

describe("orchestrate", () => {
  it("lets the engine decide and the model only explain", async () => {
    const model = modelReturning({ explanation: "You hit the top of the range on every set, so move to 62.5 kg for 3 sets.", follow_up_question: "What RIR did the last set feel like?" });
    const { deps, audits } = setup({ model });
    const res = await orchestrate(USER, recommend, deps);
    expect(res).toMatchObject({
      request_id: "req-1",
      status: "ok",
      decision: { action: "increase_load", target_load_kg: 62.5, target_reps: [8, 12], sets: 3 },
      explanation_source: "model",
      follow_up_question: "What RIR did the last set feel like?",
      reason_codes: ["effort_unknown", "top_of_range"],
      safety: { status: "clear" },
      versions: { engine: 1, rule: 1, context: 2 },
      decision_id: null,
    });
    const sent = JSON.parse(model.json.mock.calls[0][0].prompt);
    expect(model.json.mock.calls[0][1]).toEqual({ userId: "user-1", aiConsent: true });
    expect(sent.decision.target_load_kg).toBe(62.5);
    expect(JSON.stringify(sent)).not.toContain("private note");
    expect(audits[0]).toMatchObject({ modelOutcome: "ok", engine: "progression", status: "ok", model: { provider: "gemini" } });
    expect(audits[0].inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("keeps the decision and falls back to rules when the model quotes a different number", async () => {
    const { deps, audits } = setup({ model: modelReturning({ explanation: "Jump to 70 kg.", follow_up_question: null }) });
    const res = await orchestrate(USER, recommend, deps);
    expect(res.decision).toMatchObject({ target_load_kg: 62.5 });
    expect(res.explanation_source).toBe("rules");
    expect(res.explanation).toContain("top of the rep range");
    expect(audits[0].modelOutcome).toBe("rejected");
    expect(audits[0].validationIssues[0]).toBe("explanation:conflict");
  });

  it("does not send the journal to a model without AI consent", async () => {
    const model = modelReturning({ explanation: "x", follow_up_question: null });
    const { deps, audits } = setup({ model, consent: false });
    const res = await orchestrate(USER, recommend, deps);
    expect(model.json).not.toHaveBeenCalled();
    expect(res.explanation_source).toBe("rules");
    expect(audits[0].modelOutcome).toBe("skipped_no_consent");
  });

  it("still answers from rules when the model fails or none is configured", async () => {
    const failing: GatewayModel = { available: () => true, json: async () => Promise.reject(new Error("down")) };
    const a = setup({ model: failing });
    expect((await orchestrate(USER, recommend, a.deps)).explanation_source).toBe("rules");
    expect(a.audits[0].modelOutcome).toBe("failed");
    const b = setup({ model: null });
    expect((await orchestrate(USER, recommend, b.deps)).status).toBe("ok");
    expect(b.audits[0].modelOutcome).toBe("skipped_no_model");
  });

  it("returns a safety block from the engine unchanged", async () => {
    const { deps } = setup({ journal: journal(["shoulder"]) });
    const res = await orchestrate(USER, recommend, deps);
    expect(res).toMatchObject({ status: "blocked", decision: null, safety: { status: "blocked" }, explanation: "A saved injury rules this exercise out for now." });
  });

  it("says unavailable, without reading the journal, when no engine serves the request", async () => {
    const { deps, loadContext, audits } = setup({ engines: false });
    const res = await orchestrate(USER, recommend, deps);
    expect(res).toMatchObject({ status: "unavailable", decision: null });
    expect(loadContext).not.toHaveBeenCalled();
    expect(audits[0].status).toBe("unavailable");
    const chat = await orchestrate(USER, request({ request_type: "chat", message: "hi" }), setup().deps);
    expect(chat.status).toBe("unavailable");
  });

  it("refuses a session that is not in this person's journal", async () => {
    const { deps } = setup();
    const req = request({ request_type: "workout_recommendation", context: { exercise_id: "bench-press", session_id: "someone-elses" } });
    await expect(orchestrate(USER, req, deps)).rejects.toEqual(new GatewayError(404, "That session isn't in your journal."));
  });

  it("is unavailable for a locked or missing journal", async () => {
    const envelope = { baumbEnc: 1, kdf: "argon2id", salt: "s", t: 3, m: 65536, p: 1, nonce: "n", ciphertext: "c" };
    expect((await orchestrate(USER, recommend, setup({ journal: envelope }).deps)).message).toMatch(/locked/);
    expect((await orchestrate(USER, recommend, setup({ journal: null }).deps)).message).toMatch(/no saved journal/);
  });
});

describe("prepareContext", () => {
  it("evaluates on the session's own date and ignores a future date", () => {
    const withSession = request({ request_type: "workout_analysis", context: { session_id: "w1" } });
    const a = prepareContext(journal(), 1, true, withSession, NOW);
    expect(a.ok && a.context.asOf).toBe("2026-11-03");
    expect(a.ok && a.session?.id).toBe("w1");
    const future = request({ request_type: "chat", message: "hi", context: { date: "2027-01-01" } });
    const b = prepareContext(journal(), 1, true, future, NOW);
    expect(b.ok && b.context.asOf).toBe("2026-11-05");
  });
});

describe("gatewayStatus", () => {
  it("lists what is available without naming keys", () => {
    const status = gatewayStatus(createEngineRegistry([stubEngine as never]), ["gemini"]);
    expect(status).toEqual({
      gateway_version: 1,
      model: { available: true, providers: ["gemini"] },
      request_types: [
        { type: "chat", available: false },
        { type: "workout_recommendation", available: true },
        { type: "workout_analysis", available: false },
      ],
      decision_history: false,
      knowledge_base: false,
    });
    expect(JSON.stringify(status)).not.toMatch(/KEY/);
  });
});
