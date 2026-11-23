import { getSessionUser } from "@/server/auth";
import { HttpError, errorResponse } from "@/server/http";
import { listApprovedMuscles } from "@/server/workout-intelligence";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const body = await listApprovedMuscles();
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
