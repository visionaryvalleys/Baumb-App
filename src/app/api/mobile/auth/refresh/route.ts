import type { NextRequest } from "next/server";
import { createMobileSession, destroySessionToken, hashToken } from "@/server/auth";
import { query } from "@/server/db";
import { errorResponse, HttpError, readJson } from "@/server/http";

/**
 * Rotate opaque mobile session: validate current token, delete it, issue a new one.
 * v1 uses the same opaque token as both access and refresh.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ refreshToken?: string }>(req, 4_000);
    const refreshToken = String(body.refreshToken ?? "").trim();
    if (!refreshToken) throw new HttpError(400, "Missing refresh token.");

    const rows = await query<{ user_id: string }>(
      "SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()",
      [hashToken(refreshToken)],
    );
    const row = rows[0];
    if (!row) throw new HttpError(401, "Session expired. Sign in again.");

    await destroySessionToken(refreshToken);
    const session = await createMobileSession(row.user_id.toLowerCase(), req.headers.get("user-agent"));
    return Response.json({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
