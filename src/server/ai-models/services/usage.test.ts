import { describe, expect, it, vi } from "vitest";
import { HttpError } from "../../http";
import { addUsage, breachError, checkLimits, errorCode, usageLimits } from "./usage";

vi.mock("server-only", () => ({}));

const limits = { projectPerMinute: 60, projectDailyTokens: 1_000_000 };
const under = { projectLastMinute: 10, projectTokensToday: 5_000, userInWindow: 3 };

describe("checkLimits", () => {
  it("allows a call under every limit", () => {
    expect(checkLimits(under, limits, { max: 30, windowMs: 3_600_000 })).toBeNull();
  });

  it("stops the whole project before one person", () => {
    expect(checkLimits({ ...under, projectLastMinute: 60, userInWindow: 30 }, limits, { max: 30, windowMs: 1 })).toBe("project_rate");
    expect(checkLimits({ ...under, projectTokensToday: 1_000_000 }, limits, null)).toBe("project_tokens");
    expect(checkLimits({ ...under, userInWindow: 30 }, limits, { max: 30, windowMs: 1 })).toBe("user_rate");
  });

  it("has no per-person limit for shared work", () => {
    expect(checkLimits({ ...under, userInWindow: 10_000 }, limits, null)).toBeNull();
  });
});

describe("usageLimits", () => {
  it("reads positive whole numbers and falls back otherwise", () => {
    expect(usageLimits({})).toEqual({ projectPerMinute: 60, projectDailyTokens: 2_000_000 });
    expect(usageLimits({ AI_PROJECT_MAX_PER_MINUTE: "15", AI_PROJECT_DAILY_TOKENS: "500000.7" })).toEqual({ projectPerMinute: 15, projectDailyTokens: 500_000 });
    expect(usageLimits({ AI_PROJECT_MAX_PER_MINUTE: "-1", AI_PROJECT_DAILY_TOKENS: "lots" })).toEqual({ projectPerMinute: 60, projectDailyTokens: 2_000_000 });
  });
});

describe("errors", () => {
  it("tells a person their own limit apart from a busy service", () => {
    expect(breachError("user_rate")).toMatchObject({ status: 429, code: "ai_user_limit" });
    expect(breachError("project_rate")).toMatchObject({ status: 503, code: "ai_busy" });
    expect(breachError("project_tokens")).toMatchObject({ status: 503, code: "ai_budget" });
  });

  it("records short codes, never message text", () => {
    expect(errorCode(new HttpError(502, "Ostin couldn't answer right now."))).toBe("http_502");
    expect(errorCode(new HttpError(403, "x", "ai_consent_required"))).toBe("ai_consent_required");
    expect(errorCode(Object.assign(new Error("slow"), { name: "TimeoutError" }))).toBe("timeout");
    expect(errorCode(new SyntaxError("Unexpected token"))).toBe("bad_output");
    expect(errorCode(new Error("my weight is 80 kg"))).toBe("error");
  });

  it("adds token counts", () => {
    expect(addUsage({ inputTokens: 1, outputTokens: 2, totalTokens: 3 }, { inputTokens: 10, outputTokens: 20, totalTokens: 30 })).toEqual({ inputTokens: 11, outputTokens: 22, totalTokens: 33 });
  });
});
