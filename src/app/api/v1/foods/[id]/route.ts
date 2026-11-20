import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertBrowserOrigin, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { confirmFood, getFood, retireFood, updateFood } from "@/server/nutrition/foods";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/foods/{id} — one food with its facts, portions and provenance. Accepts legacy ids (nin-rice). */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    const food = await getFood(user.id, id.slice(0, 80));
    if (!food) throw new HttpError(404, "That food doesn't exist.");
    return Response.json({ food }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * PATCH /api/v1/foods/{id} — owner only.
 *   { "confirm": true }  accepts an AI proposal as it stands.
 *   a FoodInput body     replaces name, state, values and portions (old values stay closed in history) and confirms.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`food-write:${user.id}`, 60, 60_000, "You're editing foods very quickly. Wait a minute and try again.");
    const { id } = await params;
    const body = await readJson<{ confirm?: unknown }>(req, 20_000);
    const food = body && typeof body === "object" && body.confirm === true ? await confirmFood(user.id, id) : await updateFood(user.id, id, body);
    return Response.json({ food }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/v1/foods/{id} — owner only. Retires the food; logged meals keep their snapshot. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertBrowserOrigin(req); // no JSON body on DELETE; the Origin check alone keeps cross-site forms out
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    await retireFood(user.id, id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
