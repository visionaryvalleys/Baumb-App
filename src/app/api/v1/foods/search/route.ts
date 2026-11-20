import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, errorResponse } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { SEARCH_LIMIT, searchFoods } from "@/server/nutrition/foods";

/** GET /api/v1/foods/search?q=idli&limit=20 — reference foods plus the signed-in person's own foods. */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`food-search:${user.id}`, 120, 60_000, "You're searching very quickly. Wait a minute and try again.");
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const limit = Number(req.nextUrl.searchParams.get("limit")) || SEARCH_LIMIT;
    const result = await searchFoods(user.id, q.slice(0, 160), limit);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
