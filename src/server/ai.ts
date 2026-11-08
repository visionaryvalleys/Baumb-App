import "server-only";
import type { ChatMessage, Effort } from "./anthropic";

export type { ChatMessage, Effort };
export type AiProvider = "gemini" | "openai" | "anthropic";

export interface AiImage {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiJsonOptions {
  system: string;
  prompt: string;
  schema: object;
  maxTokens: number;
  effort: Effort;
  timeoutMs: number;
  cacheKey?: string;
  image?: AiImage;
  /** Overrides the provider's default model. */
  model?: string;
  onUsage?: (usage: TokenUsage) => void;
}

export interface AiStreamOptions {
  system: string;
  context?: string;
  messages: ChatMessage[];
  maxTokens: number;
  effort: Effort;
  signal: AbortSignal;
  timeoutMs: number;
  cacheKey?: string;
  model?: string;
  /** Called with the latest totals while the answer streams; the last call is final. */
  onUsage?: (usage: TokenUsage) => void;
}

function effort(value: string | undefined, fallback: Effort): Effort {
  return value === "low" || value === "medium" || value === "high" ? value : fallback;
}
export const FOOD_EFFORT = effort(process.env.AI_FOOD_EFFORT ?? process.env.ANTHROPIC_FOOD_EFFORT, "medium");
export const CHAT_EFFORT = effort(process.env.AI_CHAT_EFFORT ?? process.env.ANTHROPIC_CHAT_EFFORT, "low");

export const PROVIDER_KEYS: Record<AiProvider, string> = { gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY" };
export const PROVIDER_ORDER: AiProvider[] = ["gemini", "openai", "anthropic"];

export const hasProviderKey = (p: AiProvider) => Boolean(process.env[PROVIDER_KEYS[p]]?.trim());

/** AI_PROVIDER when its key is set, otherwise the first provider with a key (Gemini, OpenAI, Anthropic), otherwise none. */
export function aiProvider(): AiProvider | null {
  const preferred = process.env.AI_PROVIDER?.trim().toLowerCase() as AiProvider | undefined;
  if (preferred && PROVIDER_ORDER.includes(preferred) && hasProviderKey(preferred)) return preferred;
  return PROVIDER_ORDER.find(hasProviderKey) ?? null;
}

export const aiEnabled = () => aiProvider() !== null;
