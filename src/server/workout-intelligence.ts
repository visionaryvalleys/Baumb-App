import "server-only";
import { generateWorkoutPlan } from "@/calculations/workout";
import { describeProgramme, type ProgrammeSessionView } from "@/engine/workout/programme";
import { hashInput } from "@/engine/workout/contract";
import { isJournalEnvelope } from "@/lib/journal-envelope";
import { getExercise } from "@/lib/exercises";
import type { AppState, EquipmentAccess, Goal, Profile } from "@/lib/types";
import { HttpError } from "@/server/http";
import { isUniqueViolation, query, withTransaction, type Sql } from "@/server/db";

export interface ProgrammeDraft {
  draftId: string;
  status: "draft" | "published" | "retired";
  ruleVersion: number;
  knowledgeVersion: number;
  sessions: ProgrammeSessionView[];
  warnings: string[];
  explanation: string;
}

const RULE_VERSION = 1;
const KNOWLEDGE_VERSION = 1;

function asState(value: unknown): AppState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state = value as AppState;
  if (state.schemaVersion !== 2 || !state.profile || !Array.isArray(state.workouts)) return null;
  return state;
}

async function flagOn(sql: Sql, flag: string): Promise<boolean> {
  const rows = await sql<{ enabled: boolean }>("SELECT enabled FROM workout_intelligence.feature_flags WHERE flag = $1", [flag]);
  if (!rows.length) return true;
  return rows[0].enabled;
}

async function variationId(sql: Sql, exerciseId: string): Promise<string> {
  const name = getExercise(exerciseId)?.name ?? exerciseId;
  const family = await sql<{ id: string }>(
    `INSERT INTO exercise.exercises (code, name, status)
     VALUES ($1, $2, 'draft')
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [exerciseId, name],
  );
  const variation = await sql<{ id: string }>(
    `INSERT INTO exercise.exercise_variations (exercise_id, name, legacy_id, status)
     VALUES ($1, $2, $3, 'draft')
     ON CONFLICT (legacy_id) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [family[0].id, name, exerciseId],
  );
  return variation[0].id;
}

function draftFrom(row: { output_snapshot: ProgrammeDraft; status?: string }): ProgrammeDraft {
  const draft = row.output_snapshot;
  if (row.status === "published" || row.status === "retired" || row.status === "draft") draft.status = row.status;
  return draft;
}

export async function createProgrammeDraft(userId: string): Promise<ProgrammeDraft> {
  const enabled = await flagOn(query, "programme_draft");
  if (!enabled) throw new HttpError(404, "Programme review is off.", "PROGRAMME_DISABLED");
  const rows = await query<{ state_json: AppState | string }>("SELECT state_json FROM user_data WHERE user_id = $1", [userId]);
  const raw = rows[0]?.state_json;
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (isJournalEnvelope(parsed)) throw new HttpError(409, "This journal is encrypted on the server, so the review stays on this phone.");
  const state = asState(parsed);
  const goal = state?.goal;
  const profile = state?.profile;
  if (!state || !goal || !profile) throw new HttpError(400, "Finish your goal before reviewing a programme.", "INVALID_PROGRAMME_INPUT");
  const weight = [...(state.weights ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const input = {
    goal: goal.type,
    experience: goal.experience,
    daysPerWeek: goal.daysPerWeek,
    sessionMinutes: goal.sessionMinutes,
    split: goal.split ?? null,
    trainingPlace: goal.trainingPlace ?? null,
    equipment: profile.equipment,
    sex: profile.sex,
    weightKg: weight?.weightKg ?? null,
    injuries: profile.injuries,
    conditions: profile.conditions,
  };
  const inputHash = hashInput(input);
  const existing = await query<{ output_snapshot: ProgrammeDraft; status: ProgrammeDraft["status"] }>(
    `SELECT d.output_snapshot, v.status
     FROM workout_intelligence.program_decisions d
     JOIN training_science.program_versions v ON v.id = (d.output_snapshot->>'draftId')::uuid AND v.user_id = d.user_id
     WHERE d.user_id = $1 AND d.input_hash = $2 AND d.decision_status <> 'rejected'
     ORDER BY d.created_at DESC
     LIMIT 1`,
    [userId, inputHash],
  );
  if (existing[0]) return draftFrom(existing[0]);
  return saveDraft(userId, goal, profile, weight?.weightKg ?? null, input, inputHash);
}

async function saveDraft(userId: string, goal: Goal, profile: Profile, weightKg: number | null, input: unknown, inputHash: string): Promise<ProgrammeDraft> {
  const generated = generateWorkoutPlan(
    goal,
    profile.equipment satisfies EquipmentAccess,
    weightKg != null ? { sex: profile.sex, weightKg, injuries: profile.injuries, conditions: profile.conditions } : undefined,
  );
  const described = describeProgramme(generated.plan, generated.flags);
  try {
    return await withTransaction(async (sql) => {
      await sql(
        `INSERT INTO training_science.program_templates (code, name, status)
         VALUES ('journal', 'Journal programme', 'draft')
         ON CONFLICT (code) DO NOTHING`,
      );
      const templates = await sql<{ id: string }>("SELECT id FROM training_science.program_templates WHERE code = 'journal'");
      const numbers = await sql<{ version_number: number }>("SELECT COALESCE(MAX(version_number), 0) + 1 AS version_number FROM training_science.program_versions WHERE user_id = $1", [userId]);
      const versions = await sql<{ id: string }>(
        `INSERT INTO training_science.program_versions (user_id, template_id, version_number, rules_version, knowledge_version, status)
         VALUES ($1, $2, $3, $4, $5, 'draft')
         RETURNING id`,
        [userId, templates[0].id, numbers[0].version_number, RULE_VERSION, KNOWLEDGE_VERSION],
      );
      const draftId = versions[0].id;
      for (let index = 0; index < generated.plan.days.length; index += 1) {
        const day = generated.plan.days[index];
        const sessions = await sql<{ id: string }>(
          `INSERT INTO training_science.program_sessions (program_version_id, session_order, name, target_duration_minutes, focus, day_assignment)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [draftId, index + 1, day.name, day.estimatedMinutes, day.focus, day.weekday],
        );
        let order = 1;
        for (const item of day.exercises) {
          const variation = await variationId(sql, item.exerciseId);
          await sql(
            `INSERT INTO training_science.session_exercises (session_id, exercise_variation_id, exercise_order, sets_target, rep_min, rep_max, rest_seconds, rpe_target)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [sessions[0].id, variation, order, item.sets, item.repsMin, item.repsMax, item.restSec, item.rpeTarget],
          );
          order += 1;
        }
      }
      const draft: ProgrammeDraft = { draftId, status: "draft", ruleVersion: RULE_VERSION, knowledgeVersion: KNOWLEDGE_VERSION, ...described };
      await sql(
        `INSERT INTO workout_intelligence.program_decisions (user_id, decision_type, decision_status, input_snapshot, output_snapshot, input_hash, knowledge_version, algorithm_version, rule_version)
         VALUES ($1, 'programme_draft', 'recorded', $2::jsonb, $3::jsonb, $4, $5, $5, $6)`,
        [userId, JSON.stringify(input), JSON.stringify(draft), inputHash, KNOWLEDGE_VERSION, RULE_VERSION],
      );
      await sql(
        `INSERT INTO workout_intelligence.decision_hypotheses (decision_id, hypothesis_text, hypothesis_type, status)
         SELECT id, 'The saved goal still fits the current training rules.', 'programme_fit', 'open'
         FROM workout_intelligence.program_decisions
         WHERE user_id = $1 AND input_hash = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [userId, inputHash],
      );
      await sql(
        `INSERT INTO workout_intelligence.decision_alternatives (decision_id, alternative, expected_benefit, selection_status)
         SELECT id, 'Keep the schedule already on the plan screen.', 'No change to logged sessions.', 'considered'
         FROM workout_intelligence.program_decisions
         WHERE user_id = $1 AND input_hash = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [userId, inputHash],
      );
      return draft;
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const again = await query<{ output_snapshot: ProgrammeDraft; status: ProgrammeDraft["status"] }>(
      `SELECT d.output_snapshot, v.status
       FROM workout_intelligence.program_decisions d
       JOIN training_science.program_versions v ON v.id = (d.output_snapshot->>'draftId')::uuid AND v.user_id = d.user_id
       WHERE d.user_id = $1 AND d.input_hash = $2
       ORDER BY d.created_at DESC
       LIMIT 1`,
      [userId, inputHash],
    );
    if (again[0]) return draftFrom(again[0]);
    throw err;
  }
}

async function setStatus(userId: string, draftId: string, status: "published" | "retired", decision: "accepted" | "rejected"): Promise<ProgrammeDraft> {
  const updated = await query<{ id: string }>(
    status === "published"
      ? `UPDATE training_science.program_versions
         SET status = 'published', published_at = now()
         WHERE id = $1 AND user_id = $2 AND status = 'draft'
         RETURNING id`
      : `UPDATE training_science.program_versions
         SET status = 'retired'
         WHERE id = $1 AND user_id = $2 AND status = 'draft'
         RETURNING id`,
    [draftId, userId],
  );
  if (!updated.length) {
    const current = await query<{ status: string }>("SELECT status FROM training_science.program_versions WHERE id = $1 AND user_id = $2", [draftId, userId]);
    if (!current[0]) throw new HttpError(404, "That programme version was not found.");
    if (current[0].status === "published" && status === "published") return readDraft(userId, draftId);
    throw new HttpError(409, "That programme version can no longer be changed.");
  }
  await query(
    `UPDATE workout_intelligence.program_decisions
     SET decision_status = $3, output_snapshot = jsonb_set(output_snapshot, '{status}', to_jsonb($4::text))
     WHERE user_id = $1 AND output_snapshot->>'draftId' = $2`,
    [userId, draftId, decision, status],
  );
  return readDraft(userId, draftId);
}

async function readDraft(userId: string, draftId: string): Promise<ProgrammeDraft> {
  const rows = await query<{ output_snapshot: ProgrammeDraft; status: ProgrammeDraft["status"] }>(
    `SELECT d.output_snapshot, v.status
     FROM workout_intelligence.program_decisions d
     JOIN training_science.program_versions v ON v.id = $2::uuid AND v.user_id = d.user_id
     WHERE d.user_id = $1 AND d.output_snapshot->>'draftId' = $2::text
     ORDER BY d.created_at DESC
     LIMIT 1`,
    [userId, draftId],
  );
  if (!rows[0]) throw new HttpError(404, "That programme version was not found.");
  return draftFrom(rows[0]);
}

export function acceptProgramme(userId: string, draftId: string) {
  return setStatus(userId, draftId, "published", "accepted");
}

export function rejectProgramme(userId: string, draftId: string) {
  return setStatus(userId, draftId, "retired", "rejected");
}

export async function listApprovedMuscles() {
  const enabled = await flagOn(query, "knowledge_read");
  if (!enabled) throw new HttpError(404, "Anatomy review is off.", "KNOWLEDGE_DISABLED");
  const items = await query<{ id: string; code: string; name: string; reviewStatus: string; knowledgeVersion: number }>(
    `SELECT id, code, name, status AS "reviewStatus", knowledge_version AS "knowledgeVersion"
     FROM anatomy.muscles
     WHERE status = 'approved'
     ORDER BY id
     LIMIT 50`,
  );
  return { items, next: null };
}
