import { currentGatewayStatus } from "@/server/ai-gateway";
import { getSessionUser } from "@/server/auth";
import { HttpError, errorResponse } from "@/server/http";

/** What the AI gateway can serve for the signed-in person right now. */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    return Response.json(currentGatewayStatus(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
