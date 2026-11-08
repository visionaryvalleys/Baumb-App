import "server-only";
import { randomUUID } from "node:crypto";
import { isMissingRelation, query } from "../../db";
import { type UsageCounts, type UsageStore, breachError, checkLimits } from "./usage";

const TABLE_RECHECK_MS = 5 * 60_000;
const RETENTION_SWEEP_MS = 60 * 60_000;

type Query = <T extends Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

/** Usage in Postgres (`ai_requests`). Until that table exists, calls go ahead unrecorded and the in-memory limits still apply. */
export function createDbUsageStore(q: Query = query, newId: () => string = randomUUID, now: () => number = Date.now): UsageStore {
  let missingAt = -Infinity;
  let sweptAt = -Infinity;

  const missing = (err: unknown) => {
    if (!isMissingRelation(err)) return false;
    if (now() - missingAt > TABLE_RECHECK_MS) console.warn("[ai-models] ai_requests is missing, so AI usage isn't recorded or limited across servers yet.");
    missingAt = now();
    return true;
  };

  function sweep() {
    if (now() - sweptAt < RETENTION_SWEEP_MS) return;
    sweptAt = now();
    void q("DELETE FROM ai_requests WHERE created_at < now() - interval '90 days'").catch(() => {});
  }

  return {
    async reserve(task, userId, userLimit, limits) {
      if (now() - missingAt < TABLE_RECHECK_MS) return null;
      try {
        const [row] = await q<{ project_minute: number; project_tokens: string | number; user_window: number }>(
          `SELECT
             (SELECT count(*)::int FROM ai_requests WHERE created_at > now() - interval '1 minute') AS project_minute,
             (SELECT coalesce(sum(total_tokens), 0)::bigint FROM ai_requests WHERE created_at >= date_trunc('day', now(), 'UTC')) AS project_tokens,
             (SELECT count(*)::int FROM ai_requests WHERE user_id = $1::uuid AND task = $2 AND created_at > now() - make_interval(secs => $3)) AS user_window`,
          [userId, task, userLimit ? userLimit.windowMs / 1000 : 0],
        );
        const counts: UsageCounts = { projectLastMinute: Number(row?.project_minute ?? 0), projectTokensToday: Number(row?.project_tokens ?? 0), userInWindow: Number(row?.user_window ?? 0) };
        const breach = checkLimits(counts, limits, userLimit);
        if (breach) throw breachError(breach);
        const id = newId();
        await q("INSERT INTO ai_requests (id, user_id, task) VALUES ($1, $2::uuid, $3)", [id, userId, task]);
        sweep();
        return id;
      } catch (err) {
        if (missing(err)) return null;
        throw err;
      }
    },

    async finish(ticket, r) {
      if (!ticket) return;
      try {
        await q(
          `UPDATE ai_requests
           SET status = $2, provider = $3, model = $4, failed_over = $5, input_tokens = $6, output_tokens = $7, total_tokens = $8,
               latency_ms = $9, error = $10, finished_at = now()
           WHERE id = $1`,
          [ticket, r.status, r.provider, r.model, r.failedOver.join(","), r.usage?.inputTokens ?? 0, r.usage?.outputTokens ?? 0, r.usage?.totalTokens ?? 0, Math.round(r.latencyMs), r.error],
        );
      } catch (err) {
        if (!missing(err)) console.warn("[ai-models] couldn't record AI usage:", err instanceof Error ? err.message : err);
      }
    },
  };
}
