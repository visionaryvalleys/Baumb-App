export type AlertEvent = { name: string; detail: string; at: number };

type Sink = (event: AlertEvent) => void | Promise<void>;

const sinks = new Set<Sink>();
const hits = new Map<string, number[]>();

export const ALERT_WINDOW_MS = 5 * 60_000;
export const ALERT_THRESHOLD = 5;

export function addAlertSink(sink: Sink) {
  sinks.add(sink);
  return () => sinks.delete(sink);
}

export function resetAlerts() {
  hits.clear();
  sinks.clear();
}

/**
 * Counts failures in a five-minute window and raises one alert when the count reaches five.
 * The detail is a fixed sentence. Callers must not pass request bodies, meals, or credentials.
 */
export async function noteFailure(name: string, now = Date.now()): Promise<AlertEvent | null> {
  const recent = (hits.get(name) ?? []).filter((at) => now - at < ALERT_WINDOW_MS);
  recent.push(now);
  hits.set(name, recent);
  if (recent.length !== ALERT_THRESHOLD) return null;
  const event: AlertEvent = { name, detail: `${ALERT_THRESHOLD} ${name} failures in 5 minutes`, at: now };
  for (const sink of sinks) await sink(event);
  return event;
}

/** Delivers an alert to the log, Sentry when configured, a webhook when configured, and ops_alerts. */
export async function deliverAlert(event: AlertEvent): Promise<void> {
  console.error(`alert ${event.name}: ${event.detail}`);
  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.captureMessage(event.detail, "error");
  }
  const webhook = process.env.ALERT_WEBHOOK_URL;
  if (webhook) {
    await fetch(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: event.name, detail: event.detail, at: event.at }),
    });
  }
  if (process.env.VITEST || process.env.NODE_ENV === "test") return;
  const { query } = await import("./db");
  await query("INSERT INTO ops_alerts (name, detail) VALUES ($1, $2)", [event.name, event.detail]);
}
