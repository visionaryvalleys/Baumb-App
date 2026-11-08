import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { query } from "@/server/db";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";

/** Records the signed-in person's consent to AI processing of their data. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const body = await readJson<{ consent?: unknown }>(req, 1_000);
    if (body.consent !== "yes") throw new HttpError(400, "Consent wasn't given.");
    await query("UPDATE users SET ai_consent_at = now() WHERE id = $1 AND ai_consent_at IS NULL", [user.id]);
    return Response.json({ aiConsent: true });
  } catch (err) {
    return errorResponse(err);
  }
}
