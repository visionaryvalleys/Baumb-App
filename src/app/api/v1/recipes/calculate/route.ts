import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { previewRecipe } from "@/server/nutrition/recipes";

/** POST /api/v1/recipes/calculate — the builder's preview. Same RecipeInput as a save; nothing is written. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`recipe-calc:${user.id}`, 240, 60_000, "That's a lot of recalculating. Wait a minute and try again.");
    const body = await readJson<unknown>(req, 60_000);
    const { nutrition, ingredients } = await previewRecipe(user.id, body);
    return Response.json({ nutrition, ingredients }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
