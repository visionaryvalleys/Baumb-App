import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { readLabel, readLabelImage } from "@/server/nutrition/label-read";

/** POST /api/v1/products/label-read — Gemini proposes label numbers from a photo. Nothing is stored. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`label-read:${user.id}`, 20, 3_600_000, "That's a lot of label photos. Wait a while, or type the numbers.");
    const body = await readJson<{ image?: string }>(req, 2_000_000);
    const proposal = await readLabel(readLabelImage(body?.image), { aiConsent: user.aiConsent });
    return Response.json({ proposal }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
