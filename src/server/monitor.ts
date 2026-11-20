const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const DATABASE_URL = /postgres(?:ql)?:\/\/\S+/gi;
const SESSION = /baumb_session=[^;\s]+/gi;
const SECRET_ASSIGNMENT = /\b(password|authorization|api[_-]?key|token)\b\s*[:=]\s*\S+/gi;
const BLOCKED = /nutrition|meal|state_json|password|postgres:\/\//i;

/** Removes credentials and account content from text that might be sent to an error tracker. */
export function redactText(value: string): string {
  return value.replace(DATABASE_URL, "[database]").replace(EMAIL, "[email]").replace(SESSION, "baumb_session=[token]").replace(SECRET_ASSIGNMENT, "$1=[redacted]");
}

export function reportableError(err: unknown): Error | null {
  const source = err instanceof Error ? err : new Error("unknown");
  const message = redactText(source.message);
  if (BLOCKED.test(message)) return null;
  const clean = new Error(message);
  clean.name = source.name || "Error";
  if (source.stack && !BLOCKED.test(source.stack)) clean.stack = redactText(source.stack);
  return clean;
}

/** Counts an unexpected server error and, when SENTRY_DSN is set, sends a scrubbed copy. Expected HTTP errors are not reported. */
export async function reportUnhandled(err: unknown): Promise<void> {
  const { noteFailure } = await import("./alerts");
  await noteFailure("unhandled");
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  const clean = reportableError(err);
  if (!clean) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureException(clean);
}
