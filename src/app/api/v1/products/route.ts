import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { createProduct, listMyProducts } from "@/server/nutrition/products";

/** GET /api/v1/products — the signed-in person's active products, newest first. */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const products = await listMyProducts(user.id);
    return Response.json({ products }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/v1/products — save a pack after every label number has been confirmed. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`product-write:${user.id}`, 60, 60_000, "You're saving products very quickly. Wait a minute and try again.");
    const body = await readJson<unknown>(req, 40_000);
    const product = await createProduct(user.id, body);
    return Response.json({ product }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
