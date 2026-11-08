import { describe, expect, it, vi } from "vitest";
import { HttpError } from "../../http";
import type { ModelProvider } from "../interfaces/model-provider";
import { MEAL_ESTIMATE_SCHEMA } from "../schemas/meal-estimate";
import { fakeProvider, memoryUsage, textStream } from "../test-fixtures";
import { CONSENT_REQUIRED, createModelExecutor } from "./model-execution";

vi.mock("server-only", () => ({}));

const ME = { userId: "user-1", aiConsent: true };
const usage = (n: number) => ({ inputTokens: n, outputTokens: n, totalTokens: 2 * n });

function setup(providers: ModelProvider[], opts: { refuse?: Error } = {}) {
  const u = memoryUsage(opts);
  let clock = 0;
  const models = createModelExecutor({
    providers,
    preferred: () => "gemini",
    usage: u.store,
    limits: () => ({ projectPerMinute: 60, projectDailyTokens: 1_000_000 }),
    env: {},
    now: () => (clock += 100),
  });
  return { models, ...u };
}

async function readAll(stream: ReadableStream<Uint8Array>) {
  return new Response(stream).text();
}

describe("json tasks", () => {
  it("applies the task's schema, tokens and timeout and records who answered", async () => {
    const gemini = fakeProvider("gemini", {
      json: async (opts) => {
        opts.onUsage?.(usage(50));
        return { items: [], note: "" };
      },
    });
    const { models, reserve, finished } = setup([gemini.provider]);
    const run = await models.json("meal_estimate", { system: "s", prompt: "2 roti" }, ME);
    expect(run).toMatchObject({ provider: "gemini", model: "gemini-default", failedOver: [] });
    expect(gemini.json.mock.calls[0][0]).toMatchObject({ schema: MEAL_ESTIMATE_SCHEMA, maxTokens: 600, timeoutMs: 45_000, cacheKey: "baumb-meal-estimate", model: "gemini-default" });
    expect(reserve).toHaveBeenCalledWith("meal_estimate", "user-1", { max: 30, windowMs: 3_600_000 }, expect.any(Object));
    expect(finished).toEqual([{ ticket: "ticket-1", record: { status: "ok", provider: "gemini", model: "gemini-default", failedOver: [], usage: usage(50), latencyMs: 100, error: null } }]);
  });

  it("refuses personal-data tasks without consent before anything is sent or counted", async () => {
    const gemini = fakeProvider("gemini");
    const { models, reserve } = setup([gemini.provider]);
    await expect(models.json("meal_estimate", { system: "s", prompt: "p" }, { userId: "user-1", aiConsent: false })).rejects.toMatchObject({ status: 403, code: CONSENT_REQUIRED });
    expect(gemini.json).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });

  it("does not need consent for shared work that carries nothing about a person", async () => {
    const gemini = fakeProvider("gemini", { json: async () => ({ items: [] }) });
    const { models } = setup([gemini.provider]);
    await expect(models.json("food_lookup", { system: "s", prompt: "idli" }, { userId: null, aiConsent: false })).resolves.toMatchObject({ value: { items: [] } });
  });

  it("fails over on an outage and counts the tokens of every attempt", async () => {
    const gemini = fakeProvider("gemini", {
      json: async (opts) => {
        opts.onUsage?.(usage(5));
        throw new HttpError(503, "busy");
      },
    });
    const openai = fakeProvider("openai", {
      json: async (opts) => {
        opts.onUsage?.(usage(20));
        return { ok: true };
      },
    });
    const { models, finished } = setup([gemini.provider, openai.provider]);
    const run = await models.json("food_lookup", { system: "s", prompt: "p" }, { userId: null, aiConsent: false });
    expect(run).toMatchObject({ value: { ok: true }, provider: "openai", failedOver: ["gemini"] });
    expect(finished[0].record).toMatchObject({ status: "ok", provider: "openai", failedOver: ["gemini"], usage: usage(25) });
  });

  it("does not fail over on a bad request, and records a code rather than the message", async () => {
    const gemini = fakeProvider("gemini", { json: async () => Promise.reject(new HttpError(400, "My weight is 80 kg")) });
    const openai = fakeProvider("openai");
    const { models, finished } = setup([gemini.provider, openai.provider]);
    await expect(models.json("food_lookup", { system: "s", prompt: "p" }, ME)).rejects.toMatchObject({ status: 400 });
    expect(openai.json).not.toHaveBeenCalled();
    expect(finished[0].record).toMatchObject({ status: "failed", provider: null, error: "http_400" });
  });

  it("calls no model when a usage limit is reached", async () => {
    const gemini = fakeProvider("gemini");
    const { models } = setup([gemini.provider], { refuse: new HttpError(503, "Ostin is busy right now. Try again in a minute.", "ai_busy") });
    await expect(models.json("food_lookup", { system: "s", prompt: "p" }, ME)).rejects.toMatchObject({ code: "ai_busy" });
    expect(gemini.json).not.toHaveBeenCalled();
  });

  it("is unavailable with no configured provider, and rejects a stream task called as JSON", async () => {
    const { models } = setup([fakeProvider("gemini", {}, false).provider]);
    expect(models.available("trainer_chat")).toBe(false);
    expect(models.providers()).toEqual([]);
    await expect(models.json("food_lookup", { system: "s", prompt: "p" }, ME)).rejects.toMatchObject({ status: 503 });
    await expect(models.json("trainer_chat", { system: "s", prompt: "p" }, ME)).rejects.toThrow(/stream task/);
  });
});

describe("stream tasks", () => {
  const chat = (signal = new AbortController().signal) => ({ system: "s", messages: [{ role: "user" as const, content: "hi" }], signal });

  it("records usage once the answer has finished streaming", async () => {
    const gemini = fakeProvider("gemini", {
      stream: async (opts) => {
        opts.onUsage?.(usage(7));
        return textStream(["Eat ", "more dal"]);
      },
    });
    const { models, finished } = setup([gemini.provider]);
    const run = await models.stream("trainer_chat", chat(), ME);
    expect(gemini.stream.mock.calls[0][0]).toMatchObject({ maxTokens: 4_000, timeoutMs: 90_000, cacheKey: "baumb-chat" });
    expect(finished).toHaveLength(0);
    expect(await readAll(run.stream)).toBe("Eat more dal");
    expect(finished).toHaveLength(1);
    expect(finished[0].record).toMatchObject({ status: "ok", provider: "gemini", usage: usage(7) });
  });

  it("records a cancelled answer once", async () => {
    const gemini = fakeProvider("gemini", { stream: async () => textStream(["a", "b", "c"]) });
    const { models, finished } = setup([gemini.provider]);
    const run = await models.stream("trainer_chat", chat(), ME);
    await run.stream.cancel();
    await run.stream.cancel().catch(() => {});
    expect(finished).toHaveLength(1);
  });

  it("fails over before the first text, but not after the person stopped the request", async () => {
    const gemini = fakeProvider("gemini", { stream: async () => Promise.reject(new HttpError(503, "busy")) });
    const openai = fakeProvider("openai", { stream: async () => textStream(["ok"]) });
    const { models } = setup([gemini.provider, openai.provider]);
    expect((await models.stream("trainer_chat", chat(), ME)).provider).toBe("openai");

    const stopped = new AbortController();
    stopped.abort();
    openai.stream.mockClear();
    await expect(models.stream("trainer_chat", chat(stopped.signal), ME)).rejects.toMatchObject({ status: 503 });
    expect(openai.stream).not.toHaveBeenCalled();
  });

  it("needs consent for chat", async () => {
    const { models } = setup([fakeProvider("gemini").provider]);
    await expect(models.stream("trainer_chat", chat(), { userId: "user-1", aiConsent: false })).rejects.toMatchObject({ status: 403, code: CONSENT_REQUIRED });
  });
});
