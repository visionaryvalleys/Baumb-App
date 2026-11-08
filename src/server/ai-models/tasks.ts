import { CHAT_EFFORT, type Effort, FOOD_EFFORT } from "../ai";
import { FOOD_LOOKUP_SCHEMA } from "./schemas/food-lookup";
import { MEAL_ESTIMATE_SCHEMA } from "./schemas/meal-estimate";
import { WORKOUT_EXPLANATION_SCHEMA } from "./schemas/workout-explanation";

/**
 * Every job a model is allowed to do. Calculations (calorie targets, progression, readiness) are never model tasks;
 * they stay in the deterministic engines and a model may only explain their result.
 */
export const AI_TASKS = ["trainer_chat", "meal_estimate", "food_lookup", "workout_explanation"] as const;
export type AiTask = (typeof AI_TASKS)[number];

export interface TaskPolicy {
  mode: "json" | "stream";
  /** Structured output the answer must match. Streams are free text. */
  schema: object | null;
  /** Sends the person's own data, so it needs their recorded AI consent. */
  personalData: boolean;
  maxOutputTokens: number;
  timeoutMs: number;
  effort: Effort;
  cacheKey: string;
  /** Per-person limit shared by every server instance; null when the call isn't made for one person. */
  userLimit: { max: number; windowMs: number } | null;
  /** Try the next configured provider when one is down or busy. */
  failover: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const AI_TASK_POLICIES: Record<AiTask, TaskPolicy> = {
  trainer_chat: {
    mode: "stream",
    schema: null,
    personalData: true,
    maxOutputTokens: 4_000,
    timeoutMs: 90_000,
    effort: CHAT_EFFORT,
    cacheKey: "baumb-chat",
    userLimit: { max: 200, windowMs: DAY },
    failover: true,
  },
  meal_estimate: {
    mode: "json",
    schema: MEAL_ESTIMATE_SCHEMA,
    personalData: true,
    maxOutputTokens: 600,
    timeoutMs: 45_000,
    effort: "low",
    cacheKey: "baumb-meal-estimate",
    userLimit: { max: 30, windowMs: HOUR },
    failover: true,
  },
  food_lookup: {
    mode: "json",
    schema: FOOD_LOOKUP_SCHEMA,
    personalData: false,
    maxOutputTokens: 16_000,
    timeoutMs: 45_000,
    effort: FOOD_EFFORT,
    cacheKey: "baumb-food",
    userLimit: null,
    failover: true,
  },
  workout_explanation: {
    mode: "json",
    schema: WORKOUT_EXPLANATION_SCHEMA,
    personalData: true,
    maxOutputTokens: 600,
    timeoutMs: 20_000,
    effort: "low",
    cacheKey: "ostin-explain",
    userLimit: { max: 300, windowMs: DAY },
    failover: true,
  },
};
