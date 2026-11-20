import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { createFood, listMyFoods } from "@/server/nutrition/foods";

/** GET /api/v1/foods — the signed-in person's own foods, provisional ones (waiting for confirmation) first. */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const foods = await listMyFoods(user.id);
    return Response.json({ foods }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/v1/foods — add a private food. Body is a FoodInput; numbers are decimal strings. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`food-write:${user.id}`, 60, 60_000, "You're adding foods very quickly. Wait a minute and try again.");
    const body = await readJson<unknown>(req, 20_000);
    const food = await createFood(user.id, body);
    return Response.json({ food }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
