import { type Issue, type Validated, invalid, isLocalDate, isRecord, valid, validId } from "@/engine/workout";
import { getExercise } from "@/lib/exercises";
import type { LocalDate } from "@/lib/types";

/** Bump when the request or response contract changes. */
export const GATEWAY_VERSION = 1;

export const REQUEST_TYPES = ["chat", "workout_recommendation", "workout_analysis"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const MESSAGE_MAX_CHARS = 2_000;
export const REQUEST_MAX_BYTES = 8_000;

const CONTEXT_KEYS = new Set(["session_id", "exercise_id", "date"]);
const TOP_KEYS = new Set(["request_type", "context", "message"]);
const IDENTITY_KEYS = new Set(["user_id", "userId", "uid", "account_id"]);

export interface GatewayRequest {
  requestType: RequestType;
  context: {
    /** A workout id from the signed-in person's own journal. Ownership is checked when the context is loaded. */
    sessionId: string | null;
    /** A catalogue exercise id, e.g. `bench-press`. */
    exerciseId: string | null;
    date: LocalDate | null;
  };
  message: string | null;
}

/**
 * The shape every AI request must have before it reaches the orchestrator.
 * Identity never comes from the body: a user id anywhere in the request is rejected outright.
 */
export function validateGatewayRequest(raw: unknown): Validated<GatewayRequest> {
  if (!isRecord(raw)) return invalid([{ path: "body", code: "type", message: "Expected a JSON object." }]);
  const issues: Issue[] = [];
  const ctx = raw.context == null ? {} : raw.context;

  for (const key of Object.keys(raw)) {
    if (IDENTITY_KEYS.has(key)) issues.push({ path: key, code: "conflict", message: "The account comes from your session, not the request." });
    else if (!TOP_KEYS.has(key)) issues.push({ path: key, code: "unknown_value", message: "Unknown field." });
  }

  const requestType = raw.request_type;
  if (typeof requestType !== "string" || !(REQUEST_TYPES as readonly string[]).includes(requestType))
    issues.push({ path: "request_type", code: "unknown_value", message: `request_type must be one of ${REQUEST_TYPES.join(", ")}.` });

  let sessionId: string | null = null;
  let exerciseId: string | null = null;
  let date: LocalDate | null = null;
  if (!isRecord(ctx)) issues.push({ path: "context", code: "type", message: "context must be an object." });
  else {
    for (const key of Object.keys(ctx)) {
      if (IDENTITY_KEYS.has(key)) issues.push({ path: `context.${key}`, code: "conflict", message: "The account comes from your session, not the request." });
      else if (!CONTEXT_KEYS.has(key)) issues.push({ path: `context.${key}`, code: "unknown_value", message: "Unknown field." });
    }
    if (ctx.session_id != null) {
      if (validId(ctx.session_id)) sessionId = ctx.session_id;
      else issues.push({ path: "context.session_id", code: "format", message: "session_id must be a workout id." });
    }
    if (ctx.exercise_id != null) {
      if (typeof ctx.exercise_id === "string" && getExercise(ctx.exercise_id)) exerciseId = ctx.exercise_id;
      else issues.push({ path: "context.exercise_id", code: "unknown_value", message: "exercise_id is not in the exercise catalogue." });
    }
    if (ctx.date != null) {
      if (isLocalDate(ctx.date)) date = ctx.date;
      else issues.push({ path: "context.date", code: "format", message: "date must be YYYY-MM-DD." });
    }
  }

  let message: string | null = null;
  if (raw.message != null) {
    if (typeof raw.message !== "string") issues.push({ path: "message", code: "type", message: "message must be text." });
    else if (raw.message.length > MESSAGE_MAX_CHARS) issues.push({ path: "message", code: "range", message: `Keep the message under ${MESSAGE_MAX_CHARS} characters.` });
    else message = raw.message.trim() || null;
  }

  if (requestType === "chat" && !message) issues.push({ path: "message", code: "required", message: "Ask a question first." });
  if (requestType === "workout_recommendation" && !exerciseId) issues.push({ path: "context.exercise_id", code: "required", message: "A recommendation needs an exercise_id." });
  if (requestType === "workout_analysis" && !sessionId) issues.push({ path: "context.session_id", code: "required", message: "An analysis needs a session_id." });

  if (issues.length) return invalid(issues);
  return valid({ requestType: requestType as RequestType, context: { sessionId, exerciseId, date }, message });
}
