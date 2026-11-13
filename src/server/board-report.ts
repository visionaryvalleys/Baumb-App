import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { query } from "./db";
import { HttpError } from "./http";
import { recoveryMailConfigured, sendMail } from "./mail";

const REPORT_INBOX = "visionaryvalleys@gmail.com";

export type NameMask = "hidden" | "removed";

function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

/** A reported name stays hidden for its reporter until the review link removes it for everyone. */
export async function nameMasks(viewerId: string, people: { id: string; name: string }[]): Promise<Map<string, NameMask>> {
  const masks = new Map<string, NameMask>();
  if (!people.length) return masks;
  const rows = await query<{ reported_user_id: string; display_name: string; reporter_id: string; approved_at: Date | null }>(
    "SELECT reported_user_id, display_name, reporter_id, approved_at FROM board_reports WHERE reported_user_id = ANY($1::uuid[])",
    [people.map((person) => person.id)],
  );
  for (const person of people) {
    const matches = rows.filter((row) => row.reported_user_id === person.id && row.display_name === person.name);
    const key = `${person.id}\n${person.name}`;
    if (matches.some((row) => row.approved_at)) masks.set(key, "removed");
    else if (matches.some((row) => row.reporter_id === viewerId)) masks.set(key, "hidden");
  }
  return masks;
}

/** Hides the current board name for the reporter and emails the review link. */
export async function reportBoardName(reporterId: string, reportedUserId: string, reason: string, origin: string): Promise<void> {
  if (reporterId === reportedUserId) throw new HttpError(400, "You can't report your own name.");
  const scores = await query<{ display_name: string }>("SELECT display_name FROM board_scores WHERE user_id = $1", [reportedUserId]);
  const name = scores[0]?.display_name?.trim();
  if (!name) throw new HttpError(404, "That name isn't on the board.");
  const approved = await query<{ id: string }>("SELECT id FROM board_reports WHERE reported_user_id = $1 AND display_name = $2 AND approved_at IS NOT NULL LIMIT 1", [reportedUserId, name]);
  if (approved[0]) return;
  const existing = await query<{ id: string }>(
    "SELECT id FROM board_reports WHERE reporter_id = $1 AND reported_user_id = $2 AND display_name = $3 LIMIT 1",
    [reporterId, reportedUserId, name],
  );
  if (existing[0]) return;
  if (!recoveryMailConfigured()) throw new HttpError(503, "The report email isn't available right now.");
  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  await query("INSERT INTO board_reports (id, reporter_id, reported_user_id, display_name, token_hash) VALUES ($1, $2, $3, $4, $5)", [
    id,
    reporterId,
    reportedUserId,
    name,
    hashToken(token),
  ]);
  const reporter = await query<{ name: string; display_name: string | null }>(
    "SELECT u.name, s.display_name FROM users u LEFT JOIN board_scores s ON s.user_id = u.id WHERE u.id = $1",
    [reporterId],
  );
  const reporterName = reporter[0]?.display_name?.trim() || reporter[0]?.name?.trim() || "Unknown";
  try {
    await sendMail({
      to: REPORT_INBOX,
      subject: "Ostin leaderboard report",
      text: `Reported by: ${reporterName}\nReason: ${reason}\nReported name: ${name}\n\nOpen this link to remove the name for everyone:\n${origin}/api/leaderboard/report/approve?token=${encodeURIComponent(token)}\n`,
    });
  } catch (err) {
    await query("DELETE FROM board_reports WHERE id = $1", [id]);
    throw err;
  }
}

/** The link in the review email removes that name for every signed-in person. */
export async function approveBoardReport(token: string): Promise<void> {
  if (!token || token.length > 200) throw new HttpError(400, "This approval link is invalid.");
  const rows = await query<{ id: string }>("UPDATE board_reports SET approved_at = COALESCE(approved_at, now()) WHERE token_hash = $1 RETURNING id", [hashToken(token)]);
  if (!rows[0]) throw new HttpError(400, "This approval link is invalid.");
}
