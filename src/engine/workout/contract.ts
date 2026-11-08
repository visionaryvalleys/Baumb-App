import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Confidence } from "@/lib/types";
import type { WorkoutUserContext } from "./context";
import { CONFIDENCE_LEVELS, ENGINE_IDS, type EngineId, type EngineStatus, type MissingData, type ReasonCode, SAFETY_STATUSES, type SafetyStatus, isOneOf } from "./enums";
import { type Issue, type Validated, invalid, valid } from "./validation";

/** What every sub-engine receives. `now` is passed in so an engine never reads a clock. */
export interface EngineInput<P> {
  context: WorkoutUserContext;
  payload: P;
  now: number;
}

export interface EngineConfidence {
  level: Confidence;
  /** Why confidence is not higher, e.g. `effort_unknown`, `insufficient_history`. */
  reasons: ReasonCode[];
  /** What the person could log to raise it, as missing-data keys. */
  toImprove: MissingData[];
}

/** What an engine's rules return. The runner adds versions, the input hash and timestamps. */
export interface EngineEvaluation<D> {
  status: EngineStatus;
  readonly decision: D | null;
  /** What the decision is about, e.g. `exercise:bench-press`. A newer decision on the same subject supersedes older proposals. */
  subject: string | null;
  reasonCodes: ReasonCode[];
  confidence: EngineConfidence;
  missingData: MissingData[];
  safety: { status: SafetyStatus; reasonCodes: ReasonCode[] };
}

export interface EngineOutput<D> extends EngineEvaluation<D> {
  engine: EngineId;
  engineVersion: number;
  ruleVersion: number;
  contextVersion: number;
  /** SHA-256 of the canonical engine, versions, context and payload. Same input, same hash. */
  inputHash: string;
  evaluatedAt: number;
  expiresAt: number | null;
}

export interface SubEngine<P, D> {
  id: EngineId;
  /** Bump when the engine's inputs or output shape change. */
  version: number;
  /** Bump when a decision rule or threshold changes. */
  ruleVersion: number;
  /** How long a decision stays actionable. Omit for no expiry. */
  ttlMs?: number;
  validatePayload(raw: unknown): Validated<P>;
  evaluate(input: EngineInput<P>): EngineEvaluation<D>;
}

/** JSON with object keys sorted at every level, so equal values always serialise to equal text. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("Non-finite numbers cannot be hashed.");
    if (value === undefined || typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") throw new TypeError(`Cannot hash a ${typeof value}.`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonicalJson(v))).join(",")}]`;
  const entries = Object.keys(value)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(",")}}`;
}

export function hashInput(value: unknown): string {
  return bytesToHex(sha256(utf8ToBytes(canonicalJson(value))));
}

const sortedUnique = <T extends string>(list: T[]) => [...new Set(list)].sort();

/** Rules every engine output must obey, whatever the engine. Safety always wins. */
export function checkEvaluation<D>(evaluation: EngineEvaluation<D>): Issue[] {
  const issues: Issue[] = [];
  const { status, decision, safety, confidence } = evaluation;
  if (!isOneOf(SAFETY_STATUSES, safety?.status)) issues.push({ path: "safety.status", code: "unknown_value", message: "Unknown safety status." });
  if (!isOneOf(CONFIDENCE_LEVELS, confidence?.level)) issues.push({ path: "confidence.level", code: "unknown_value", message: "Unknown confidence level." });
  if (status === "ok" && decision == null) issues.push({ path: "decision", code: "required", message: "An ok result needs a decision." });
  if (status === "unavailable" && decision != null) issues.push({ path: "decision", code: "conflict", message: "An unavailable result cannot carry a decision." });
  if ((safety?.status === "blocked" || safety?.status === "refer") && status !== "blocked")
    issues.push({ path: "status", code: "conflict", message: "A blocked or referred safety status must block the result." });
  return issues;
}

/**
 * Validates the payload, runs the engine, enforces the shared rules and stamps the output.
 * Deterministic: the same engine version, context, payload and `now` give the same output.
 */
export function runEngine<P, D>(engine: SubEngine<P, D>, context: WorkoutUserContext, rawPayload: unknown, now: number): Validated<EngineOutput<D>> {
  if (!Number.isFinite(now)) return invalid([{ path: "now", code: "type", message: "now must be epoch milliseconds." }]);
  const payload = engine.validatePayload(rawPayload);
  if (!payload.ok) return payload;

  let evaluation: EngineEvaluation<D>;
  try {
    evaluation = engine.evaluate({ context, payload: payload.value, now });
  } catch (err) {
    return invalid([{ path: "engine", code: "conflict", message: `Engine ${engine.id} failed: ${err instanceof Error ? err.message : String(err)}` }]);
  }
  const problems = checkEvaluation(evaluation);
  if (problems.length) return invalid(problems);

  const inputHash = hashInput({ engine: engine.id, engineVersion: engine.version, ruleVersion: engine.ruleVersion, context, payload: payload.value });
  return valid(
    {
      ...evaluation,
      reasonCodes: sortedUnique(evaluation.reasonCodes),
      missingData: sortedUnique(evaluation.missingData),
      confidence: { ...evaluation.confidence, reasons: sortedUnique(evaluation.confidence.reasons), toImprove: sortedUnique(evaluation.confidence.toImprove) },
      safety: { ...evaluation.safety, reasonCodes: sortedUnique(evaluation.safety.reasonCodes) },
      engine: engine.id,
      engineVersion: engine.version,
      ruleVersion: engine.ruleVersion,
      contextVersion: context.contextVersion,
      inputHash,
      evaluatedAt: now,
      expiresAt: engine.ttlMs ? now + engine.ttlMs : null,
    },
    payload.warnings,
  );
}

export interface EngineRegistry {
  get(id: string): SubEngine<unknown, unknown> | undefined;
  ids(): EngineId[];
}

/** One engine per id. Registering an unknown or duplicate id is a programming error. */
export function createEngineRegistry(engines: SubEngine<never, unknown>[]): EngineRegistry {
  const map = new Map<EngineId, SubEngine<unknown, unknown>>();
  for (const engine of engines) {
    if (!isOneOf(ENGINE_IDS, engine.id)) throw new Error(`Unknown engine id: ${engine.id}`);
    if (map.has(engine.id)) throw new Error(`Engine registered twice: ${engine.id}`);
    if (!Number.isInteger(engine.version) || engine.version < 1 || !Number.isInteger(engine.ruleVersion) || engine.ruleVersion < 1)
      throw new Error(`Engine ${engine.id} needs positive integer versions.`);
    map.set(engine.id, engine as unknown as SubEngine<unknown, unknown>);
  }
  return {
    get: (id) => (isOneOf(ENGINE_IDS, id) ? map.get(id) : undefined),
    ids: () => [...map.keys()].sort(),
  };
}
