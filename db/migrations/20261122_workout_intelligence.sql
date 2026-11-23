-- Phase 2 workout-intelligence foundation. Additive and empty.
-- Not loaded by ensureSchema. Do not apply to the default branch from the app server.
-- The published-version function is plpgsql, so it contains semicolons inside the body.

CREATE SCHEMA IF NOT EXISTS evidence;
CREATE SCHEMA IF NOT EXISTS anatomy;
CREATE SCHEMA IF NOT EXISTS biomechanics;
CREATE SCHEMA IF NOT EXISTS exercise;
CREATE SCHEMA IF NOT EXISTS training_science;
CREATE SCHEMA IF NOT EXISTS workout_intelligence;

CREATE TABLE IF NOT EXISTS evidence.evidence_sources (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type           TEXT NOT NULL CHECK (source_type IN ('textbook', 'peer-reviewed article', 'systematic review', 'meta-analysis', 'consensus statement', 'official reference', 'other')),
  title                 TEXT NOT NULL,
  authors               TEXT,
  publication_year      INT CHECK (publication_year IS NULL OR publication_year BETWEEN 1500 AND 2100),
  journal_or_publisher  TEXT,
  doi                   TEXT,
  url                   TEXT,
  accessed_at           TIMESTAMPTZ,
  source_quality        TEXT,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence.evidence_claims (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_code          TEXT NOT NULL UNIQUE,
  claim_text          TEXT NOT NULL,
  claim_type          TEXT NOT NULL,
  population_context  TEXT,
  measurement_method  TEXT,
  limitations         TEXT,
  confidence_level    TEXT,
  review_status       TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  reviewed_by         UUID REFERENCES users (id),
  reviewed_at         TIMESTAMPTZ,
  valid_from          TIMESTAMPTZ,
  valid_until         TIMESTAMPTZ,
  knowledge_version   INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from),
  CHECK (review_status <> 'approved' OR reviewed_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS evidence.claim_sources (
  claim_id            UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  source_id           UUID NOT NULL REFERENCES evidence.evidence_sources (id) ON DELETE RESTRICT,
  support_type        TEXT NOT NULL CHECK (support_type IN ('supports', 'contradicts', 'qualifies', 'background')),
  notes               TEXT,
  specific_location   TEXT,
  PRIMARY KEY (claim_id, source_id)
);

CREATE TABLE IF NOT EXISTS anatomy.anatomical_regions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  parent_region_id  UUID REFERENCES anatomy.anatomical_regions (id) ON DELETE RESTRICT,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (parent_region_id IS NULL OR parent_region_id <> id)
);

CREATE TABLE IF NOT EXISTS anatomy.anatomical_structures (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  structure_type        TEXT NOT NULL CHECK (structure_type IN ('bone', 'landmark', 'tendon', 'fascia', 'ligament', 'other')),
  region_id             UUID REFERENCES anatomy.anatomical_regions (id) ON DELETE RESTRICT,
  parent_structure_id   UUID REFERENCES anatomy.anatomical_structures (id) ON DELETE RESTRICT,
  laterality            TEXT NOT NULL CHECK (laterality IN ('left', 'right', 'bilateral', 'midline', 'not_applicable')),
  description           TEXT,
  status                TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version     INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (parent_structure_id IS NULL OR parent_structure_id <> id)
);

CREATE TABLE IF NOT EXISTS anatomy.muscles (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  common_name         TEXT,
  parent_muscle_id    UUID REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  region_id           UUID REFERENCES anatomy.anatomical_regions (id) ON DELETE RESTRICT,
  muscle_type         TEXT,
  laterality_support  TEXT CHECK (laterality_support IS NULL OR laterality_support IN ('left', 'right', 'bilateral', 'midline', 'not_applicable')),
  description         TEXT,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version   INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (parent_muscle_id IS NULL OR parent_muscle_id <> id)
);

CREATE TABLE IF NOT EXISTS anatomy.muscle_attachments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_id           UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  structure_id        UUID NOT NULL REFERENCES anatomy.anatomical_structures (id) ON DELETE RESTRICT,
  attachment_type     TEXT NOT NULL CHECK (attachment_type IN ('origin', 'insertion', 'shared', 'other')),
  attachment_detail   TEXT,
  laterality          TEXT NOT NULL CHECK (laterality IN ('left', 'right', 'bilateral', 'midline', 'not_applicable')),
  source_claim_id     UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status       TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS anatomy.muscle_aliases (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_id     UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  alias         TEXT NOT NULL,
  language_code TEXT NOT NULL,
  alias_type    TEXT NOT NULL CHECK (alias_type IN ('common', 'abbreviation', 'regional', 'translation')),
  UNIQUE (muscle_id, language_code, alias)
);

CREATE TABLE IF NOT EXISTS anatomy.muscle_architecture (
  id                                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_id                               UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  architecture_type                       TEXT NOT NULL CHECK (architecture_type IN ('parallel', 'fusiform', 'convergent', 'unipennate', 'bipennate', 'multipennate', 'circular', 'other')),
  fascicle_orientation                    TEXT,
  physiological_cross_sectional_area      NUMERIC,
  fascicle_length                         NUMERIC,
  sarcomere_or_architecture_notes         TEXT,
  measurement_context                     TEXT,
  source_claim_id                         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status                           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL),
  CHECK (physiological_cross_sectional_area IS NULL OR measurement_context IS NOT NULL),
  CHECK (fascicle_length IS NULL OR measurement_context IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS evidence.claim_muscles (
  claim_id  UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  muscle_id UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  PRIMARY KEY (claim_id, muscle_id)
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS biomechanics.movements (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  description         TEXT,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version   INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_planes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_axes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_category_members (
  movement_id UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES biomechanics.movement_categories (id) ON DELETE RESTRICT,
  PRIMARY KEY (movement_id, category_id)
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_plane_associations (
  movement_id UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  plane_id    UUID NOT NULL REFERENCES biomechanics.movement_planes (id) ON DELETE RESTRICT,
  PRIMARY KEY (movement_id, plane_id)
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_axis_associations (
  movement_id UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  axis_id     UUID NOT NULL REFERENCES biomechanics.movement_axes (id) ON DELETE RESTRICT,
  PRIMARY KEY (movement_id, axis_id)
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_aliases (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_id   UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  alias         TEXT NOT NULL,
  language_code TEXT NOT NULL,
  UNIQUE (movement_id, language_code, alias)
);

CREATE TABLE IF NOT EXISTS biomechanics.joints (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  joint_type          TEXT,
  region_id           UUID NOT NULL REFERENCES anatomy.anatomical_regions (id) ON DELETE RESTRICT,
  description         TEXT,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version   INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS biomechanics.joint_actions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  joint_id          UUID NOT NULL REFERENCES biomechanics.joints (id) ON DELETE RESTRICT,
  movement_id       UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  action_name       TEXT NOT NULL,
  action_direction  TEXT,
  range_context     TEXT,
  source_claim_id   UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status     TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS biomechanics.movement_joint_actions (
  movement_id     UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  joint_action_id UUID NOT NULL REFERENCES biomechanics.joint_actions (id) ON DELETE RESTRICT,
  PRIMARY KEY (movement_id, joint_action_id)
);

CREATE TABLE IF NOT EXISTS biomechanics.contraction_types (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS biomechanics.muscle_movement_actions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_id             UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  joint_action_id       UUID NOT NULL REFERENCES biomechanics.joint_actions (id) ON DELETE RESTRICT,
  functional_role       TEXT NOT NULL CHECK (functional_role IN ('agonist', 'antagonist', 'synergist', 'stabiliser', 'assistant', 'neutraliser')),
  contraction_type_id   UUID REFERENCES biomechanics.contraction_types (id) ON DELETE RESTRICT,
  phase                 TEXT,
  position_context      TEXT,
  execution_context     TEXT,
  source_claim_id       UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status         TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS biomechanics.muscle_contraction_capabilities (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muscle_id             UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  contraction_type_id   UUID NOT NULL REFERENCES biomechanics.contraction_types (id) ON DELETE RESTRICT,
  context               TEXT,
  source_claim_id       UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status         TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS evidence.claim_joints (
  claim_id UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  joint_id UUID NOT NULL REFERENCES biomechanics.joints (id) ON DELETE RESTRICT,
  PRIMARY KEY (claim_id, joint_id)
);

CREATE TABLE IF NOT EXISTS evidence.claim_movements (
  claim_id    UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  movement_id UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  PRIMARY KEY (claim_id, movement_id)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS exercise.equipment (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS exercise.exercises (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  description         TEXT,
  primary_region_id   UUID REFERENCES anatomy.anatomical_regions (id) ON DELETE RESTRICT,
  movement_intent     TEXT,
  difficulty_level    TEXT,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version   INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exercise.exercise_category_members (
  exercise_id UUID NOT NULL REFERENCES exercise.exercises (id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES exercise.exercise_categories (id) ON DELETE RESTRICT,
  PRIMARY KEY (exercise_id, category_id)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_variations (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_id               UUID NOT NULL REFERENCES exercise.exercises (id) ON DELETE RESTRICT,
  name                      TEXT NOT NULL,
  legacy_id                 TEXT UNIQUE,
  grip                      TEXT,
  stance                    TEXT,
  body_position             TEXT,
  range_of_motion_notes     TEXT,
  tempo_notes               TEXT,
  execution_instructions    TEXT,
  common_errors             TEXT,
  status                    TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'approved', 'deprecated')),
  knowledge_version         INT NOT NULL DEFAULT 1 CHECK (knowledge_version >= 1),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exercise.resistance_profiles (
  id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id         UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  external_resistance_type     TEXT,
  resistance_direction          TEXT,
  range_segment                 TEXT,
  relative_demand_description   TEXT,
  quantitative_data             JSONB,
  source_claim_id               UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status                 TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_muscle_roles (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  muscle_id               UUID NOT NULL REFERENCES anatomy.muscles (id) ON DELETE RESTRICT,
  role                    TEXT NOT NULL CHECK (role IN ('primary', 'secondary', 'stabiliser')),
  emphasis_level          TEXT,
  phase                   TEXT,
  execution_context       TEXT,
  source_claim_id         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_joint_actions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  joint_action_id         UUID NOT NULL REFERENCES biomechanics.joint_actions (id) ON DELETE RESTRICT,
  role                    TEXT NOT NULL CHECK (role IN ('primary', 'secondary', 'stabilising')),
  phase                   TEXT,
  range_context           TEXT,
  source_claim_id         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_movement_patterns (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  movement_id             UUID NOT NULL REFERENCES biomechanics.movements (id) ON DELETE RESTRICT,
  contribution_role       TEXT,
  source_claim_id         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_equipment (
  exercise_variation_id UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  equipment_id          UUID NOT NULL REFERENCES exercise.equipment (id) ON DELETE RESTRICT,
  is_required           BOOLEAN NOT NULL DEFAULT FALSE,
  is_optional           BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (exercise_variation_id, equipment_id),
  CHECK (is_required <> is_optional)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_constraints (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  constraint_type         TEXT NOT NULL,
  constraint_value        TEXT,
  severity                TEXT,
  explanation             TEXT,
  source_claim_id         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  review_status           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS exercise.exercise_safety_rules (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  rule_code               TEXT NOT NULL,
  rule_description        TEXT NOT NULL,
  applicability           TEXT,
  severity                TEXT,
  review_status           TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'submitted', 'approved', 'rejected', 'retired')),
  source_claim_id         UUID REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  CHECK (review_status <> 'approved' OR source_claim_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS evidence.claim_exercises (
  claim_id    UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  exercise_id UUID NOT NULL REFERENCES exercise.exercises (id) ON DELETE RESTRICT,
  PRIMARY KEY (claim_id, exercise_id)
);

CREATE TABLE IF NOT EXISTS evidence.claim_programming_principles (
  claim_id        UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  principle_code  TEXT NOT NULL,
  PRIMARY KEY (claim_id, principle_code)
);

CREATE TABLE IF NOT EXISTS training_science.program_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  goal              TEXT,
  experience_band   TEXT,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'retired')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_science.progression_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  rules_version   INT NOT NULL CHECK (rules_version >= 1),
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'retired')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS training_science.program_versions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  template_id         UUID REFERENCES training_science.program_templates (id) ON DELETE RESTRICT,
  version_number      INT NOT NULL CHECK (version_number >= 1),
  rules_version       INT NOT NULL CHECK (rules_version >= 1),
  knowledge_version   INT NOT NULL CHECK (knowledge_version >= 1),
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'retired')),
  published_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, version_number),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS training_science.program_sessions (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_version_id        UUID NOT NULL REFERENCES training_science.program_versions (id) ON DELETE CASCADE,
  session_order             INT NOT NULL CHECK (session_order >= 1),
  name                      TEXT NOT NULL,
  target_duration_minutes   INT CHECK (target_duration_minutes IS NULL OR target_duration_minutes > 0),
  focus                     TEXT,
  day_assignment            INT CHECK (day_assignment IS NULL OR day_assignment BETWEEN 0 AND 6),
  UNIQUE (program_version_id, session_order)
);

CREATE TABLE IF NOT EXISTS training_science.session_exercises (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id              UUID NOT NULL REFERENCES training_science.program_sessions (id) ON DELETE CASCADE,
  exercise_variation_id   UUID NOT NULL REFERENCES exercise.exercise_variations (id) ON DELETE RESTRICT,
  exercise_order          INT NOT NULL CHECK (exercise_order >= 1),
  sets_target             INT CHECK (sets_target IS NULL OR sets_target > 0),
  rep_min                 INT CHECK (rep_min IS NULL OR rep_min > 0),
  rep_max                 INT CHECK (rep_max IS NULL OR rep_max > 0),
  duration_seconds        INT CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  rest_seconds            INT CHECK (rest_seconds IS NULL OR rest_seconds >= 0),
  rir_target              NUMERIC,
  rpe_target              NUMERIC,
  tempo                   TEXT,
  notes                   TEXT,
  progression_rule_id     UUID REFERENCES training_science.progression_rules (id) ON DELETE RESTRICT,
  UNIQUE (session_id, exercise_order),
  CHECK (rep_min IS NULL OR rep_max IS NULL OR rep_max >= rep_min)
);

CREATE TABLE IF NOT EXISTS workout_intelligence.program_decisions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  decision_type       TEXT NOT NULL,
  decision_status     TEXT NOT NULL DEFAULT 'recorded' CHECK (decision_status IN ('recorded', 'accepted', 'rejected')),
  input_snapshot      JSONB NOT NULL,
  output_snapshot     JSONB NOT NULL,
  input_hash          TEXT,
  knowledge_version   INT NOT NULL CHECK (knowledge_version >= 1),
  algorithm_version   INT NOT NULL CHECK (algorithm_version >= 1),
  rule_version        INT NOT NULL CHECK (rule_version >= 1),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_observations (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id                 UUID NOT NULL REFERENCES workout_intelligence.program_decisions (id) ON DELETE CASCADE,
  observation_type            TEXT NOT NULL,
  observed_value              TEXT,
  unit                        TEXT,
  observation_window_start    TIMESTAMPTZ,
  observation_window_end      TIMESTAMPTZ,
  data_quality                TEXT,
  source                      TEXT,
  recorded_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (observation_window_end IS NULL OR observation_window_start IS NULL OR observation_window_end >= observation_window_start)
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_hypotheses (
  id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id                   UUID NOT NULL REFERENCES workout_intelligence.program_decisions (id) ON DELETE CASCADE,
  hypothesis_text               TEXT NOT NULL,
  hypothesis_type               TEXT,
  prior_confidence              TEXT,
  status                        TEXT NOT NULL DEFAULT 'open',
  supporting_observations      TEXT,
  contradicting_observations   TEXT,
  created_at                    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_experiments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id       UUID NOT NULL REFERENCES workout_intelligence.program_decisions (id) ON DELETE CASCADE,
  hypothesis_id     UUID REFERENCES workout_intelligence.decision_hypotheses (id) ON DELETE RESTRICT,
  intervention      TEXT NOT NULL,
  prediction        TEXT,
  measurement_plan  TEXT,
  start_at          TIMESTAMPTZ,
  end_at            TIMESTAMPTZ,
  status            TEXT NOT NULL DEFAULT 'planned',
  CHECK (end_at IS NULL OR start_at IS NULL OR end_at >= start_at)
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_outcomes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id     UUID NOT NULL REFERENCES workout_intelligence.decision_experiments (id) ON DELETE CASCADE,
  outcome_summary   TEXT,
  measured_result   TEXT,
  data_quality      TEXT,
  evaluation        TEXT,
  confidence_after  TEXT,
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_evidence (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id   UUID NOT NULL REFERENCES workout_intelligence.program_decisions (id) ON DELETE CASCADE,
  claim_id      UUID NOT NULL REFERENCES evidence.evidence_claims (id) ON DELETE RESTRICT,
  relevance     TEXT,
  notes         TEXT
);

CREATE TABLE IF NOT EXISTS workout_intelligence.decision_alternatives (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id         UUID NOT NULL REFERENCES workout_intelligence.program_decisions (id) ON DELETE CASCADE,
  alternative         TEXT NOT NULL,
  expected_benefit    TEXT,
  tradeoffs           TEXT,
  selection_status    TEXT NOT NULL DEFAULT 'considered' CHECK (selection_status IN ('considered', 'selected', 'rejected'))
);

CREATE TABLE IF NOT EXISTS workout_intelligence.scientific_review_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type   TEXT NOT NULL,
  record_id     UUID NOT NULL,
  reviewer_id   UUID NOT NULL REFERENCES users (id),
  review_action TEXT NOT NULL CHECK (review_action IN ('submitted', 'approved', 'rejected', 'retired')),
  review_notes  TEXT,
  reviewed_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workout_intelligence.idempotency_keys (
  user_id           UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  idempotency_key   TEXT NOT NULL,
  request_hash      TEXT NOT NULL,
  response_json     JSONB NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS workout_intelligence.feature_flags (
  flag     TEXT PRIMARY KEY,
  enabled  BOOLEAN NOT NULL
);

INSERT INTO workout_intelligence.feature_flags (flag, enabled)
VALUES ('knowledge_read', TRUE), ('programme_draft', TRUE), ('adaptation', TRUE), ('ai_explanation', TRUE)
ON CONFLICT (flag) DO NOTHING;

CREATE INDEX IF NOT EXISTS muscles_approved_id ON anatomy.muscles (id) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS movements_approved_id ON biomechanics.movements (id) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS program_versions_user ON training_science.program_versions (user_id, id);
CREATE INDEX IF NOT EXISTS program_sessions_version ON training_science.program_sessions (program_version_id, session_order);
CREATE INDEX IF NOT EXISTS program_decisions_user ON workout_intelligence.program_decisions (user_id, id);
CREATE INDEX IF NOT EXISTS decision_observations_decision ON workout_intelligence.decision_observations (decision_id);
CREATE INDEX IF NOT EXISTS review_history_record ON workout_intelligence.scientific_review_history (record_type, record_id);

CREATE OR REPLACE FUNCTION anatomy.region_has_cycle(region_id uuid, parent_region_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $fn$
  SELECT $2 IS NOT NULL
    AND (
      $2 = $1
      OR EXISTS (
        WITH RECURSIVE chain AS (
          SELECT r.parent_region_id AS ancestor, 1 AS depth
          FROM anatomy.anatomical_regions r
          WHERE r.id = $2
          UNION ALL
          SELECT r.parent_region_id, c.depth + 1
          FROM anatomy.anatomical_regions r
          JOIN chain c ON r.id = c.ancestor
          WHERE r.parent_region_id IS NOT NULL AND c.depth < 32
        )
        SELECT 1 FROM chain WHERE ancestor = $1
      )
    )
$fn$;

CREATE OR REPLACE FUNCTION anatomy.muscle_has_cycle(muscle_id uuid, parent_muscle_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $fn$
  SELECT $2 IS NOT NULL
    AND (
      $2 = $1
      OR EXISTS (
        WITH RECURSIVE chain AS (
          SELECT m.parent_muscle_id AS ancestor, 1 AS depth
          FROM anatomy.muscles m
          WHERE m.id = $2
          UNION ALL
          SELECT m.parent_muscle_id, c.depth + 1
          FROM anatomy.muscles m
          JOIN chain c ON m.id = c.ancestor
          WHERE m.parent_muscle_id IS NOT NULL AND c.depth < 32
        )
        SELECT 1 FROM chain WHERE ancestor = $1
      )
    )
$fn$;

CREATE OR REPLACE FUNCTION anatomy.approved_muscle_has_provenance(muscle_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM evidence.claim_muscles WHERE muscle_id = approved_muscle_has_provenance.muscle_id
  )
$fn$;

CREATE OR REPLACE FUNCTION training_science.freeze_published()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF OLD.status = 'published' THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$fn$;

ALTER TABLE anatomy.anatomical_regions DROP CONSTRAINT IF EXISTS regions_no_cycle;
ALTER TABLE anatomy.anatomical_regions
  ADD CONSTRAINT regions_no_cycle CHECK (NOT anatomy.region_has_cycle(id, parent_region_id));

ALTER TABLE anatomy.muscles DROP CONSTRAINT IF EXISTS muscles_no_cycle;
ALTER TABLE anatomy.muscles
  ADD CONSTRAINT muscles_no_cycle CHECK (NOT anatomy.muscle_has_cycle(id, parent_muscle_id));

ALTER TABLE anatomy.muscles DROP CONSTRAINT IF EXISTS muscles_approved_have_provenance;
ALTER TABLE anatomy.muscles
  ADD CONSTRAINT muscles_approved_have_provenance CHECK (status <> 'approved' OR anatomy.approved_muscle_has_provenance(id));

DROP TRIGGER IF EXISTS program_versions_immutable ON training_science.program_versions;
CREATE TRIGGER program_versions_immutable
  BEFORE UPDATE ON training_science.program_versions
  FOR EACH ROW
  EXECUTE FUNCTION training_science.freeze_published();
