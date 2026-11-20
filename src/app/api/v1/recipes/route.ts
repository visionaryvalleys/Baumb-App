import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { createRecipe, listMyRecipes } from "@/server/nutrition/recipes";

/** GET /api/v1/recipes — the signed-in person's recipes, latest version of each, newest first. */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const recipes = await listMyRecipes(user.id);
    return Response.json({ recipes }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/v1/recipes — save a reviewed recipe (RecipeInput). Version 1, with its calculation snapshot. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`recipe-write:${user.id}`, 60, 60_000, "You're saving recipes very quickly. Wait a minute and try again.");
    const body = await readJson<unknown>(req, 60_000);
    const recipe = await createRecipe(user.id, body);
    return Response.json({ recipe }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
