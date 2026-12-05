import type { NextRequest } from "next/server";
import { destroySessionToken, getSessionUser } from "@/server/auth";
import { errorResponse, HttpError } from "@/server/http";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const authorization = req.headers.get("authorization");
    if (authorization?.toLowerCase().startsWith("bearer ")) {
      const token = authorization.slice(7).trim();
      if (token) await destroySessionToken(token);
    }
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
