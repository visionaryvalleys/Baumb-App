import { getSessionUser } from "@/server/auth";
import { errorResponse, HttpError } from "@/server/http";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    return Response.json({ user });
  } catch (err) {
    return errorResponse(err);
  }
}
