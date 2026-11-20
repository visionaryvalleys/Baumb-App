import type { NextRequest } from "next/server";
import { publicOrigin } from "@/server/google";
import { getSessionUser } from "@/server/auth";
import { reportBoardName } from "@/server/board-report";
import { HttpError, assertSameOrigin, errorResponse, rateLimit, readJson } from "@/server/http";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const body = await readJson<{ userId?: unknown; reason?: unknown }>(req, 4_000);
    const userId = typeof body.userId === "string" ? body.userId : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new HttpError(400, "That name isn't on the board.");
    if (!reason) throw new HttpError(400, "Add a reason.");
    await rateLimit(`board-report:${user.id}`, 10, 60 * 60_000);
    await reportBoardName(user.id, userId, reason, publicOrigin(req));
    return Response.json({ sent: true });
  } catch (err) {
    return errorResponse(err);
  }
}
