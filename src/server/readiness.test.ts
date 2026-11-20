import { describe, expect, it } from "vitest";
import { consumeLocal, rateBucket, RATE_WINDOW_SQL, resetLocalWindows } from "./rate-window";
import { addAlertSink, ALERT_THRESHOLD, noteFailure, resetAlerts, deliverAlert } from "./alerts";

describe("shared rate window", () => {
  it("resets after the window and trips on the next hit", () => {
    resetLocalWindows();
    const key = "signin:203.0.113.8:person@example.com";
    expect(consumeLocal(key, 1_000, 0).count).toBe(1);
    expect(consumeLocal(key, 1_000, 500).count).toBe(2);
    expect(consumeLocal(key, 1_000, 1_000).count).toBe(1);
  });

  it("stores a hash instead of the email", () => {
    const key = "signin:203.0.113.8:person@example.com";
    const bucket = rateBucket(key);
    expect(bucket).toMatch(/^[a-f0-9]{64}$/);
    expect(bucket).not.toContain("person@example.com");
    expect(RATE_WINDOW_SQL).toContain("ON CONFLICT (bucket)");
    expect(RATE_WINDOW_SQL).not.toContain(key);
  });
});

describe("failure alerts", () => {
  it("raises one alert on the fifth failure and keeps the detail free of user data", async () => {
    resetAlerts();
    const seen: string[] = [];
    addAlertSink((event) => {
      seen.push(event.detail);
    });
    for (let i = 0; i < ALERT_THRESHOLD - 1; i += 1) expect(await noteFailure("unhandled", 1_000 + i)).toBeNull();
    const alert = await noteFailure("unhandled", 1_004);
    expect(alert?.detail).toBe("5 unhandled failures in 5 minutes");
    expect(await noteFailure("unhandled", 1_005)).toBeNull();
    expect(seen).toEqual(["5 unhandled failures in 5 minutes"]);
    expect(JSON.stringify(seen)).not.toMatch(/password|nutrition|meal|@|baumb_session/i);
  });

  it("posts the alert without a meal, a password, or a token", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      calls.push(String(init?.body));
      return new Response("ok");
    }) as typeof fetch;
    process.env.ALERT_WEBHOOK_URL = "https://alerts.example/hook";
    try {
      await deliverAlert({ name: "unhandled", detail: "5 unhandled failures in 5 minutes", at: 1 });
    } finally {
      delete process.env.ALERT_WEBHOOK_URL;
      globalThis.fetch = original;
    }
    expect(calls).toEqual(['{"name":"unhandled","detail":"5 unhandled failures in 5 minutes","at":1}']);
  });
});
