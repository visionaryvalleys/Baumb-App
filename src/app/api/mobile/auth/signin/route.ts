import type { NextRequest } from "next/server";
import { normalizeEmail } from "@/lib/auth-validation";
import { createMobileSession, hashPassword, verifyPassword } from "@/server/auth";
import { query } from "@/server/db";
import { HttpError, clientKey, errorResponse, rateLimit, readJson } from "@/server/http";

let dummyHash: Promise<string> | null = null;

/** Native sign-in: returns opaque bearer tokens. Web cookie `/api/auth/signin` is unchanged. */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ email?: string; password?: string }>(req, 4_000);
    const email = normalizeEmail(String(body.email ?? ""));
    const password = String(body.password ?? "");
    if (!email || !password) throw new HttpError(400, "Enter your email and password.");
    await rateLimit(`mobile-signin:${clientKey(req)}:${email}`, 8, 15 * 60_000);

    const rows = await query<{ id: string; name: string; password_hash: string | null; ai_consent: boolean }>(
      "SELECT id, name, password_hash, (ai_consent_at IS NOT NULL) AS ai_consent FROM users WHERE email = $1",
      [email],
    );
    const row = rows[0];
    if (row && !row.password_hash) throw new HttpError(401, "This account signs in with Google.");
    const ok = row?.password_hash
      ? await verifyPassword(password, row.password_hash)
      : await verifyPassword(password, await (dummyHash ??= hashPassword("not-a-real-password-1")));
    if (!row || !ok) throw new HttpError(401, "Incorrect email or password.");

    const id = row.id.toLowerCase();
    const session = await createMobileSession(id, req.headers.get("user-agent"));
    return Response.json({
      user: { id, email, name: row.name, hasPassword: true, aiConsent: row.ai_consent },
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresAt: session.expiresAt,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
