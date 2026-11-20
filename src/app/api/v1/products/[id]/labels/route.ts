import type { NextRequest } from "next/server";
import { getSessionUser } from "@/server/auth";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";
import { limitPerUser } from "@/server/limits";
import { addLabelVersion } from "@/server/nutrition/products";

type Params = { params: Promise<{ id: string }> };

/** POST /api/v1/products/{id}/labels — a new label version. The previous version is left as it was. */
export async function POST(req: NextRequest, { params }: Params) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    await limitPerUser(`product-write:${user.id}`, 60, 60_000, "You're saving labels very quickly. Wait a minute and try again.");
    const { id } = await params;
    const body = await readJson<unknown>(req, 40_000);
    const product = await addLabelVersion(user.id, id, body);
    return Response.json({ product }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
