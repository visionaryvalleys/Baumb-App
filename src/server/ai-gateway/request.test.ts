import { describe, expect, it } from "vitest";
import { validateGatewayRequest } from "./request";

const paths = (raw: unknown) => {
  const r = validateGatewayRequest(raw);
  return r.ok ? [] : r.issues.map((i) => i.path);
};

describe("validateGatewayRequest", () => {
  it("accepts the documented recommendation request", () => {
    const r = validateGatewayRequest({ request_type: "workout_recommendation", context: { session_id: "w1", exercise_id: "bench-press" }, message: " Should I increase my weight? " });
    expect(r).toEqual({
      ok: true,
      value: { requestType: "workout_recommendation", context: { sessionId: "w1", exerciseId: "bench-press", date: null }, message: "Should I increase my weight?" },
      warnings: [],
    });
  });

  it("never takes the account from the body", () => {
    expect(paths({ request_type: "chat", message: "hi", user_id: "someone-else" })).toContain("user_id");
    expect(paths({ request_type: "chat", message: "hi", context: { userId: "x" } })).toContain("context.userId");
  });

  it("rejects unknown request types, fields and exercises", () => {
    expect(paths({ request_type: "diet_hack" })).toContain("request_type");
    expect(paths({ request_type: "chat", message: "hi", extra: 1 })).toContain("extra");
    expect(paths({ request_type: "workout_recommendation", context: { exercise_id: "bench_press" } })).toContain("context.exercise_id");
    expect(paths({ request_type: "chat", message: "hi", context: { date: "tomorrow" } })).toContain("context.date");
  });

  it("requires what each request type needs", () => {
    expect(paths({ request_type: "chat" })).toEqual(["message"]);
    expect(paths({ request_type: "workout_recommendation" })).toEqual(["context.exercise_id"]);
    expect(paths({ request_type: "workout_analysis", context: {} })).toEqual(["context.session_id"]);
  });

  it("caps the message and the shape", () => {
    expect(paths({ request_type: "chat", message: "x".repeat(2_001) })).toContain("message");
    expect(paths([])).toEqual(["body"]);
    expect(paths({ request_type: "chat", message: "hi", context: [] })).toContain("context");
  });
});
