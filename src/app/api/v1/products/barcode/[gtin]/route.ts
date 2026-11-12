import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, errorResponse } from "@/server/http";
import { findByBarcode } from "@/server/nutrition/products";

type Params = { params: Promise<{ gtin: string }> };

/** GET /api/v1/products/barcode/{gtin} — this person's product for that barcode, or 404. */
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { gtin } = await params;
    const product = await findByBarcode(user.id, gtin.slice(0, 32));
    if (!product) throw new HttpError(404, "No product of yours has that barcode.");
    return Response.json({ product }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
