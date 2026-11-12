import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertBrowserOrigin, errorResponse } from "@/server/http";
import { discontinueProduct, getProduct } from "@/server/nutrition/products";

type Params = { params: Promise<{ id: string }> };

/** GET /api/v1/products/{id} — one of this person's products, with its latest label. */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    const product = await getProduct(user.id, id.slice(0, 80));
    if (!product) throw new HttpError(404, "That product doesn't exist.");
    return Response.json({ product }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/v1/products/{id} — discontinue. Logged meals keep the label they used. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    assertBrowserOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await params;
    await discontinueProduct(user.id, id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
