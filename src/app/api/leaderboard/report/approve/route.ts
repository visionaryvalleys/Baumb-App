import type { NextRequest } from "next/server";
import { approveBoardReport } from "@/server/board-report";
import { errorResponse } from "@/server/http";

/** Opened from the review email. Approving removes the reported name for everyone. */
export async function GET(req: NextRequest) {
  try {
    await approveBoardReport(req.nextUrl.searchParams.get("token") ?? "");
    return new Response("This name is now removed for everyone.", { headers: { "content-type": "text/plain; charset=utf-8" } });
  } catch (err) {
    return errorResponse(err);
  }
}
