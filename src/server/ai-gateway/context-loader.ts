import "server-only";
import { query } from "../db";
import { type LoadedContext, prepareContext } from "./context";
import type { GatewayRequest } from "./request";

interface Row {
  state_json: unknown;
  revision: number | null;
  ai_consent_at: Date | null;
}

/** Reads the signed-in person's stored journal and AI consent. The id always comes from the session. */
export async function loadGatewayContext(userId: string, request: GatewayRequest, now: number): Promise<LoadedContext> {
  const rows = await query<Row>(
    "SELECT d.state_json, d.revision, u.ai_consent_at FROM users u LEFT JOIN user_data d ON d.user_id = u.id WHERE u.id = $1",
    [userId],
  );
  const row = rows[0];
  if (!row) return { ok: false, reason: "no_journal" };
  const journal = typeof row.state_json === "string" ? (JSON.parse(row.state_json) as unknown) : row.state_json;
  return prepareContext(journal ?? null, row.revision, row.ai_consent_at != null, request, now);
}
