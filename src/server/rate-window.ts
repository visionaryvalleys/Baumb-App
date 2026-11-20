import { createHash } from "node:crypto";

export const RATE_WINDOW_SQL = `INSERT INTO rate_windows (bucket, count, reset_at)
VALUES ($1, 1, now() + ($2::double precision * interval '1 millisecond'))
ON CONFLICT (bucket) DO UPDATE SET
  count = CASE WHEN rate_windows.reset_at <= now() THEN 1 ELSE rate_windows.count + 1 END,
  reset_at = CASE WHEN rate_windows.reset_at <= now() THEN now() + ($2::double precision * interval '1 millisecond') ELSE rate_windows.reset_at END
RETURNING count, reset_at`;

type Hit = { count: number; resetAt: number };

const local = new Map<string, Hit>();

/** One-way bucket so a limit key that contains an email is not written to the database. */
export function rateBucket(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** In-process window used by tests. Production requests use the shared SQL window. */
export function consumeLocal(key: string, windowMs: number, now = Date.now()): Hit {
  const current = local.get(key);
  if (!current || current.resetAt <= now) {
    const hit = { count: 1, resetAt: now + windowMs };
    local.set(key, hit);
    return hit;
  }
  current.count += 1;
  return current;
}

export function resetLocalWindows() {
  local.clear();
}

function sharedStore(): boolean {
  return !process.env.VITEST && process.env.NODE_ENV !== "test";
}

/** Counts one hit. Tests stay in memory. A running server shares one window across instances. */
export async function consume(key: string, windowMs: number): Promise<Hit> {
  if (!sharedStore()) return consumeLocal(key, windowMs);
  const { query } = await import("./db");
  const rows = await query<{ count: number; reset_at: Date | string }>(RATE_WINDOW_SQL, [rateBucket(key), windowMs]);
  const row = rows[0];
  if (!row) throw new Error("rate window returned no row");
  return { count: Number(row.count), resetAt: new Date(row.reset_at).getTime() };
}
