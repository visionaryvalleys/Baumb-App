import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../db", () => ({ query: vi.fn(), isMissingRelation: (err: unknown) => (err as { code?: string })?.code === "42P01" }));

const { createDbUsageStore } = await import("./usage-store");

const limits = { projectPerMinute: 60, projectDailyTokens: 1_000_000 };
const hourly = { max: 30, windowMs: 3_600_000 };

function fakeDb(counts: { project_minute: number; project_tokens: string; user_window: number } | Error) {
  const calls: { text: string; params?: unknown[] }[] = [];
  const q = vi.fn(async (text: string, params?: unknown[]) => {
    calls.push({ text, params });
    if (text.includes("count(*)")) {
      if (counts instanceof Error) throw counts;
      return [counts];
    }
    return [];
  });
  return { q: q as never, calls };
}

describe("createDbUsageStore", () => {
  it("counts, then reserves a row for this person and task", async () => {
    const db = fakeDb({ project_minute: 3, project_tokens: "1200", user_window: 2 });
    const store = createDbUsageStore(db.q, () => "id-1", () => 0);
    expect(await store.reserve("meal_estimate", "user-1", hourly, limits)).toBe("id-1");
    expect(db.calls[0].params).toEqual(["user-1", "meal_estimate", 3600]);
    expect(db.calls[1]).toMatchObject({ params: ["id-1", "user-1", "meal_estimate"] });
  });

  it("refuses without writing when a limit is reached", async () => {
    const db = fakeDb({ project_minute: 3, project_tokens: "0", user_window: 30 });
    const store = createDbUsageStore(db.q, () => "id-1", () => 0);
    await expect(store.reserve("meal_estimate", "user-1", hourly, limits)).rejects.toMatchObject({ status: 429, code: "ai_user_limit" });
    expect(db.calls.some((c) => c.text.includes("INSERT"))).toBe(false);
  });

  it("lets calls through unrecorded while the table is missing, and doesn't ask again for five minutes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb(Object.assign(new Error("relation does not exist"), { code: "42P01" }));
    let now = 0;
    const store = createDbUsageStore(db.q, () => "id-1", () => now);
    expect(await store.reserve("trainer_chat", "user-1", hourly, limits)).toBeNull();
    now = 60_000;
    expect(await store.reserve("trainer_chat", "user-1", hourly, limits)).toBeNull();
    expect(db.calls).toHaveLength(1);
    now = 6 * 60_000;
    await store.reserve("trainer_chat", "user-1", hourly, limits);
    expect(db.calls).toHaveLength(2);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("stores the outcome without any prompt or answer text", async () => {
    const db = fakeDb({ project_minute: 0, project_tokens: "0", user_window: 0 });
    const store = createDbUsageStore(db.q, () => "id-1", () => 0);
    await store.finish("id-1", { status: "ok", provider: "gemini", model: "gemini-test", failedOver: ["openai"], usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, latencyMs: 812.4, error: null });
    expect(db.calls[0].params).toEqual(["id-1", "ok", "gemini", "gemini-test", "openai", 10, 5, 15, 812, null]);
    await store.finish(null, { status: "ok", provider: null, model: null, failedOver: [], usage: null, latencyMs: 0, error: null });
    expect(db.calls).toHaveLength(1);
  });
});
