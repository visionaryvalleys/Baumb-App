import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertBrowserOrigin, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { archiveRecipe, getRecipe, updateRecipe } from "@/server/nutrition/recipes";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/recipes/{id} — one recipe version with ingredients, yield and its latest calculation. */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    const recipe = await getRecipe(user.id, id.slice(0, 80));
    if (!recipe) throw new HttpError(404, "That recipe doesn't exist.");
    return Response.json({ recipe }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** PATCH /api/v1/recipes/{id} — owner only. Body is a full RecipeInput; saved as the next version of the same recipe. */
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`recipe-write:${user.id}`, 60, 60_000, "You're editing recipes very quickly. Wait a minute and try again.");
    const { id } = await params;
    const body = await readJson<unknown>(req, 60_000);
    const recipe = await updateRecipe(user.id, id, body);
    return Response.json({ recipe }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/v1/recipes/{id} — owner only. Archives every version; logged meals keep their snapshot. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertBrowserOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    await archiveRecipe(user.id, id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
