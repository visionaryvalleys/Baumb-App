import { describe, expect, it, vi } from "vitest";
import { HttpError } from "../../http";
import { fakeProvider } from "../test-fixtures";
import { isRetryable, routeTask, taskModelEnv } from "./model-router";

vi.mock("server-only", () => ({}));

const gemini = fakeProvider("gemini").provider;
const openai = fakeProvider("openai").provider;
const anthropic = fakeProvider("anthropic").provider;
const unconfigured = fakeProvider("openai", {}, false).provider;

describe("routeTask", () => {
  it("tries the preferred provider first, then the rest in the usual order", () => {
    const routes = routeTask("meal_estimate", [gemini, openai, anthropic], { preferred: "anthropic", needsImages: false, env: {} });
    expect(routes.map((r) => r.provider.id)).toEqual(["anthropic", "gemini", "openai"]);
  });

  it("skips providers without a key", () => {
    expect(routeTask("trainer_chat", [gemini, unconfigured], { preferred: "gemini", needsImages: false, env: {} }).map((r) => r.provider.id)).toEqual(["gemini"]);
    expect(routeTask("trainer_chat", [unconfigured], { preferred: null, needsImages: false, env: {} })).toEqual([]);
  });

  it("uses a per-task model when one is set, otherwise the provider's default", () => {
    const env = { [taskModelEnv("gemini", "meal_estimate")]: "gemini-vision-test" };
    expect(taskModelEnv("gemini", "meal_estimate")).toBe("GEMINI_MODEL_MEAL_ESTIMATE");
    expect(routeTask("meal_estimate", [gemini], { preferred: "gemini", needsImages: true, env })[0].model).toBe("gemini-vision-test");
    expect(routeTask("trainer_chat", [gemini], { preferred: "gemini", needsImages: false, env })[0].model).toBe("gemini-default");
  });

  it("leaves out providers that can't take a photo when the task has one", () => {
    const textOnly = { ...openai, capabilities: { ...openai.capabilities, images: false } };
    expect(routeTask("meal_estimate", [textOnly, gemini], { preferred: "openai", needsImages: true, env: {} }).map((r) => r.provider.id)).toEqual(["gemini"]);
  });
});

describe("isRetryable", () => {
  it("retries outages, overload and timeouts but not bad requests or malformed answers", () => {
    expect(isRetryable(new HttpError(503, "busy"))).toBe(true);
    expect(isRetryable(new HttpError(429, "slow down"))).toBe(true);
    expect(isRetryable(Object.assign(new Error("t"), { name: "TimeoutError" }))).toBe(true);
    expect(isRetryable(new HttpError(400, "bad"))).toBe(false);
    expect(isRetryable(new SyntaxError("json"))).toBe(false);
  });
});
