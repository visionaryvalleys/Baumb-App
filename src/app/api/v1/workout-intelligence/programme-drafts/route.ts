import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { createProgrammeDraft } from "@/server/workout-intelligence";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`programme-draft:${user.id}`, 30, 60_000, "Wait a minute, then review the programme again.");
    await readJson(req, 1_000);
    const draft = await createProgrammeDraft(user.id);
    return Response.json(draft, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
