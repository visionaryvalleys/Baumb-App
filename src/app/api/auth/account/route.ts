import type { NextRequest } from "next/server";
import { destroySession, getSessionUser } from "@/server/auth";
import { query } from "@/server/db";
import { HttpError, assertSameOrigin, errorResponse } from "@/server/http";

export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await query("DELETE FROM users WHERE id = $1", [user.id]);
    await destroySession();
    return Response.json({ deleted: true });
  } catch (err) {
    return errorResponse(err);
  }
}
