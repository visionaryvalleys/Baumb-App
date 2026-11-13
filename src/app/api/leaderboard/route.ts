import type { NextRequest } from "next/server";
import { BOARD_VISIBLE_DAYS } from "@/lib/board-client";
import { getSessionUser } from "@/server/auth";
import { nameMasks } from "@/server/board-report";
import { query } from "@/server/db";
import { HttpError, assertSameOrigin, errorResponse, readJson } from "@/server/http";

interface ScoreRow {
  user_id: string;
  display_name: string;
  workout_count: number;
  workout_days: number;
  eligible: boolean;
  g_balance: number;
  week_count: number;
  week_start: Date | string | null;
}

interface AwardRow {
  winner_user_id: string | null;
  winner_name: string | null;
  workout_count: number | null;
  announced_at: Date | null;
}

function clamp(value: unknown, max: number): number {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, n));
}

function weekKey(value: Date | string | null): string {
  if (!value) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

async function standingsFor(userId: string) {
  const scores = await query<ScoreRow>("SELECT user_id, display_name, workout_count, workout_days, eligible, g_balance, week_count, week_start FROM board_scores WHERE week_count >= $1 ORDER BY week_count DESC, display_name ASC", [BOARD_VISIBLE_DAYS]);
  const award = (await query<AwardRow>("SELECT winner_user_id, winner_name, workout_count, announced_at FROM board_award WHERE id = 1"))[0];
  const masks = await nameMasks(userId, [
    ...scores.map((row) => ({ id: row.user_id, name: row.display_name })),
    ...(award?.winner_user_id ? [{ id: award.winner_user_id, name: award.winner_name ?? "" }] : []),
  ]);
  const shown = (id: string, name: string) => {
    const mask = masks.get(`${id}\n${name}`);
    return { name: mask ? "" : name, hidden: mask === "hidden", removed: mask === "removed" };
  };
  return {
    standings: scores.map((row) => ({
      id: row.user_id,
      ...shown(row.user_id, row.display_name),
      workoutCount: row.workout_count,
      workoutDays: row.workout_days,
      eligible: row.workout_days >= 2 && row.workout_count >= 1,
      gBalance: row.g_balance,
      weekCount: row.week_count ?? 0,
      weekStart: weekKey(row.week_start),
      leader: award?.winner_user_id === row.user_id,
      you: row.user_id === userId,
    })),
    award:
      award?.winner_user_id && award.announced_at
        ? { ...shown(award.winner_user_id, award.winner_name ?? "Athlete"), workoutCount: award.workout_count ?? 0, announcedAt: award.announced_at.toISOString() }
        : null,
  };
}

async function awardLeader() {
  const top = (
    await query<ScoreRow>("SELECT user_id, display_name, workout_count, workout_days, eligible, g_balance, week_count, week_start FROM board_scores WHERE workout_count >= 1 AND workout_days >= 2 ORDER BY workout_count DESC, updated_at ASC LIMIT 1")
  )[0];
  const current = (await query<AwardRow>("SELECT winner_user_id, winner_name, workout_count, announced_at FROM board_award WHERE id = 1"))[0];
  if (!top) {
    await query("UPDATE board_award SET winner_user_id = NULL, winner_name = NULL, workout_count = 0, announced_at = NULL WHERE id = 1");
    return;
  }
  if (current?.winner_user_id === top.user_id) {
    await query("UPDATE board_award SET winner_name = $1, workout_count = $2 WHERE id = 1", [top.display_name, top.workout_count]);
    return;
  }
  await query("UPDATE board_award SET winner_user_id = $1, winner_name = $2, workout_count = $3, announced_at = now() WHERE id = 1", [top.user_id, top.display_name, top.workout_count]);
}

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    return Response.json(await standingsFor(user.id));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const body = await readJson<{ displayName?: unknown; workoutCount?: unknown; workoutDays?: unknown; eligible?: unknown; gBalance?: unknown; weekCount?: unknown; weekStart?: unknown }>(req, 4_000);
    const displayName = (typeof body.displayName === "string" ? body.displayName : user.name).trim().slice(0, 80) || user.name;
    const workoutCount = clamp(body.workoutCount, 100_000);
    const workoutDays = clamp(body.workoutDays, 100_000);
    const weekCount = clamp(body.weekCount, 21);
    if (workoutCount < 1) {
      await query("DELETE FROM board_scores WHERE user_id = $1", [user.id]);
      await awardLeader();
      return Response.json(await standingsFor(user.id));
    }
    const eligible = workoutDays >= 2;
    const balance = eligible ? clamp(body.gBalance, 1_000_000) : 0;
    const weekStart = typeof body.weekStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.weekStart) ? body.weekStart : null;
    await query(
      `INSERT INTO board_scores (user_id, display_name, workout_count, workout_days, eligible, g_balance, week_count, week_start, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         workout_count = EXCLUDED.workout_count,
         workout_days = EXCLUDED.workout_days,
         eligible = EXCLUDED.eligible,
         g_balance = EXCLUDED.g_balance,
         week_count = EXCLUDED.week_count,
         week_start = EXCLUDED.week_start,
         updated_at = now()`,
      [user.id, displayName, workoutCount, workoutDays, eligible, balance, weekCount, weekStart],
    );
    await awardLeader();
    return Response.json(await standingsFor(user.id));
  } catch (err) {
    return errorResponse(err);
  }
}
