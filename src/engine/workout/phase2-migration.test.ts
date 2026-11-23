import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("db/migrations/20261122_workout_intelligence.sql", "utf8");

const tables = [
  "evidence.evidence_sources",
  "evidence.evidence_claims",
  "evidence.claim_sources",
  "evidence.claim_muscles",
  "evidence.claim_joints",
  "evidence.claim_movements",
  "evidence.claim_exercises",
  "evidence.claim_programming_principles",
  "anatomy.anatomical_regions",
  "anatomy.anatomical_structures",
  "anatomy.muscles",
  "anatomy.muscle_attachments",
  "anatomy.muscle_aliases",
  "anatomy.muscle_architecture",
  "biomechanics.movements",
  "biomechanics.joints",
  "biomechanics.joint_actions",
  "biomechanics.muscle_movement_actions",
  "exercise.exercises",
  "exercise.exercise_variations",
  "exercise.exercise_muscle_roles",
  "exercise.exercise_safety_rules",
  "training_science.program_versions",
  "training_science.program_sessions",
  "training_science.session_exercises",
  "workout_intelligence.program_decisions",
  "workout_intelligence.decision_observations",
  "workout_intelligence.decision_hypotheses",
  "workout_intelligence.decision_experiments",
  "workout_intelligence.decision_outcomes",
  "workout_intelligence.decision_evidence",
  "workout_intelligence.decision_alternatives",
  "workout_intelligence.scientific_review_history",
  "workout_intelligence.idempotency_keys",
];

describe("phase 2 migration", () => {
  it("creates the mapped tables and does not rewrite the live journal", () => {
    for (const table of tables) expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
    expect(sql).not.toMatch(/TRUNCATE/i);
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).not.toMatch(/ALTER\s+TABLE\s+(users|sessions|user_data|public\.foods)\b/i);
    expect(sql).toContain("user_id             UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE");
    expect(sql).toContain("review_status <> 'approved' OR source_claim_id IS NOT NULL");
    expect(sql).toContain("PRIMARY KEY (claim_id, source_id)");
  });
});
