import type { WorkoutUserContext } from "./context";
import type { EngineOutput } from "./contract";
import type { EngineId } from "./enums";
import { type Issue, type Validated, invalid, isRecord, valid } from "./validation";

export const DECISION_STATUSES = ["proposed", "accepted", "edited", "rejected", "completed", "expired", "superseded"] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];

/** Statuses a person may set. `expired` and `superseded` are set by the system only. */
export const USER_DECISION_STATUSES = ["accepted", "edited", "rejected", "completed"] as const;
export type UserDecisionStatus = (typeof USER_DECISION_STATUSES)[number];

const TRANSITIONS: Record<DecisionStatus, readonly DecisionStatus[]> = {
  proposed: ["accepted", "edited", "rejected", "expired", "superseded"],
  accepted: ["completed", "expired", "superseded"],
  edited: ["completed", "expired", "superseded"],
  rejected: [],
  completed: [],
  expired: [],
  superseded: [],
};

export const NOTE_MAX_LENGTH = 500;

export function canTransition(from: DecisionStatus, to: DecisionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Statuses a decision may be in for `to` to be allowed. */
export function allowedFrom(to: DecisionStatus): DecisionStatus[] {
  return DECISION_STATUSES.filter((from) => canTransition(from, to));
}

export function isTerminal(status: DecisionStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** A proposal past its expiry can no longer be accepted. */
export function isExpired(record: Pick<DecisionRecord, "status" | "expiresAt">, now: number): boolean {
  return record.status === "proposed" && record.expiresAt != null && now >= record.expiresAt;
}

/** One engine decision per engine version, rule version and input. Re-running the same input finds the same record. */
export function idempotencyKey(output: Pick<EngineOutput<unknown>, "engine" | "engineVersion" | "ruleVersion" | "inputHash">): string {
  return `${output.engine}:v${output.engineVersion}:r${output.ruleVersion}:${output.inputHash}`;
}

/**
 * The inputs kept with a decision: enough to explain and audit it, with the set-by-set history reduced to ids.
 * The full input can be reproduced from the journal; the hash proves whether it matches.
 */
export interface DecisionSnapshot {
  contextVersion: number;
  asOf: string;
  profile: WorkoutUserContext["profile"];
  constraints: WorkoutUserContext["constraints"];
  plan: WorkoutUserContext["plan"];
  readiness: WorkoutUserContext["readiness"];
  nutrition: WorkoutUserContext["nutrition"];
  dataQuality: WorkoutUserContext["dataQuality"];
  history: { from: string; to: string; workoutIds: string[] };
}

export function snapshotContext(context: WorkoutUserContext): DecisionSnapshot {
  return {
    contextVersion: context.contextVersion,
    asOf: context.asOf,
    profile: context.profile,
    constraints: context.constraints,
    plan: context.plan,
    readiness: context.readiness,
    nutrition: context.nutrition,
    dataQuality: context.dataQuality,
    history: { from: context.history.from, to: context.history.to, workoutIds: context.history.workouts.map((w) => w.id) },
  };
}

export interface DecisionRecord<D = unknown> {
  id: string;
  engine: EngineId;
  engineVersion: number;
  ruleVersion: number;
  contextVersion: number;
  subject: string | null;
  inputHash: string;
  idempotencyKey: string;
  /** Journal revision the context was built from, when known. */
  journalRevision: number | null;
  inputSnapshot: DecisionSnapshot;
  output: EngineOutput<D>;
  status: DecisionStatus;
  note: string | null;
  createdAt: number;
  decidedAt: number | null;
  expiresAt: number | null;
}

export function newDecisionRecord<D>(id: string, output: EngineOutput<D>, context: WorkoutUserContext, journalRevision: number | null = null): DecisionRecord<D> {
  return {
    id,
    engine: output.engine,
    engineVersion: output.engineVersion,
    ruleVersion: output.ruleVersion,
    contextVersion: output.contextVersion,
    subject: output.subject,
    inputHash: output.inputHash,
    idempotencyKey: idempotencyKey(output),
    journalRevision,
    inputSnapshot: snapshotContext(context),
    output,
    status: "proposed",
    note: null,
    createdAt: output.evaluatedAt,
    decidedAt: null,
    expiresAt: output.expiresAt,
  };
}

export interface StatusUpdate {
  status: UserDecisionStatus;
  note: string | null;
}

/** A person's response to a decision. Only the user statuses are accepted, with an optional short note. */
export function validateStatusUpdate(raw: unknown): Validated<StatusUpdate> {
  if (!isRecord(raw)) return invalid([{ path: "body", code: "type", message: "Expected an object." }]);
  const issues: Issue[] = [];
  const status = raw.status;
  if (typeof status !== "string" || !(USER_DECISION_STATUSES as readonly string[]).includes(status))
    issues.push({ path: "status", code: "unknown_value", message: `Status must be one of ${USER_DECISION_STATUSES.join(", ")}.` });
  let note: string | null = null;
  if (raw.note != null) {
    if (typeof raw.note !== "string") issues.push({ path: "note", code: "type", message: "Note must be text." });
    else if (raw.note.length > NOTE_MAX_LENGTH) issues.push({ path: "note", code: "range", message: `Note must be at most ${NOTE_MAX_LENGTH} characters.` });
    else note = raw.note.trim() || null;
  }
  if (issues.length) return invalid(issues);
  return valid({ status: status as UserDecisionStatus, note });
}
