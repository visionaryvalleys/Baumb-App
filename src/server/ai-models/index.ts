import "server-only";
import { aiProvider } from "../ai";
import { anthropicProvider } from "./providers/anthropic";
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { type ModelExecutor, createModelExecutor } from "./services/model-execution";
import { createDbUsageStore } from "./services/usage-store";
import { usageLimits } from "./services/usage";

export { CONSENT_REQUIRED, type AiCaller, type ModelRun, type StreamRun } from "./services/model-execution";
export type { ProviderId } from "./interfaces/model-provider";
export { AI_TASKS, type AiTask } from "./tasks";

/** The only entry to a model for business code. */
export const models: ModelExecutor = createModelExecutor({
  providers: [geminiProvider, openaiProvider, anthropicProvider],
  preferred: aiProvider,
  usage: createDbUsageStore(),
  limits: () => usageLimits(),
  env: process.env,
  now: Date.now,
});
