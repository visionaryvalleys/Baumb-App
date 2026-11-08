import { HttpError } from "../../http";
import type { ProviderId, TokenUsage } from "../interfaces/model-provider";
import type { AiTask, TaskPolicy } from "../tasks";

/** Project-wide ceilings, shared by every server instance. Set them to the Gemini project's quota and budget. */
export interface UsageLimits {
  projectPerMinute: number;
  projectDailyTokens: number;
}

export interface UsageCounts {
  projectLastMinute: number;
  /** Tokens used since midnight UTC. */
  projectTokensToday: number;
  /** This person's calls for this task inside the task's window. */
  userInWindow: number;
}

export type LimitBreach = "project_rate" | "project_tokens" | "user_rate";

export interface UsageRecord {
  status: "ok" | "failed";
  provider: ProviderId | null;
  model: string | null;
  failedOver: ProviderId[];
  usage: TokenUsage | null;
  latencyMs: number;
  /** A short code, never message text. */
  error: string | null;
}

/** Records every model call and refuses one that would break a limit. Holds no prompt or answer text. */
export interface UsageStore {
  /** Returns a ticket for `finish`, or null when usage can't be recorded (the table isn't there yet). */
  reserve(task: AiTask, userId: string | null, userLimit: TaskPolicy["userLimit"], limits: UsageLimits): Promise<string | null>;
  finish(ticket: string | null, record: UsageRecord): Promise<void>;
}

const positive = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export function usageLimits(env: Record<string, string | undefined> = process.env): UsageLimits {
  return {
    projectPerMinute: positive(env.AI_PROJECT_MAX_PER_MINUTE, 60),
    projectDailyTokens: positive(env.AI_PROJECT_DAILY_TOKENS, 2_000_000),
  };
}

export function checkLimits(counts: UsageCounts, limits: UsageLimits, userLimit: TaskPolicy["userLimit"]): LimitBreach | null {
  if (counts.projectLastMinute >= limits.projectPerMinute) return "project_rate";
  if (counts.projectTokensToday >= limits.projectDailyTokens) return "project_tokens";
  if (userLimit && counts.userInWindow >= userLimit.max) return "user_rate";
  return null;
}

export function breachError(breach: LimitBreach): HttpError {
  if (breach === "user_rate") return new HttpError(429, "You've reached the limit for this for now. Try again later.", "ai_user_limit");
  return new HttpError(503, "Ostin is busy right now. Try again in a minute.", breach === "project_tokens" ? "ai_budget" : "ai_busy");
}

export function errorCode(err: unknown): string {
  if (err instanceof HttpError) return err.code ?? `http_${err.status}`;
  const name = err instanceof Error ? err.name : "";
  if (name === "TimeoutError") return "timeout";
  if (name === "AbortError") return "aborted";
  if (err instanceof SyntaxError) return "bad_output";
  return "error";
}

export const NO_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

export const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  totalTokens: a.totalTokens + b.totalTokens,
});
