import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, errorResponse } from "@/server/http";
import { searchProducts } from "@/server/nutrition/products";

/** GET /api/v1/products/search?q= — this person's products. Different flavours stay as separate rows. */
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const products = await searchProducts(user.id, req.nextUrl.searchParams.get("q") ?? "");
    return Response.json({ products }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
