import { PROVIDER_ORDER } from "../../ai";
import { HttpError } from "../../http";
import type { ModelProvider, ProviderId } from "../interfaces/model-provider";
import { AI_TASK_POLICIES, type AiTask } from "../tasks";

export interface Route {
  provider: ModelProvider;
  model: string;
}

export interface RouteOptions {
  /** AI_PROVIDER, or the first provider with a key. */
  preferred: ProviderId | null;
  needsImages: boolean;
  env: Record<string, string | undefined>;
}

/** Per-task model override, e.g. GEMINI_MODEL_MEAL_ESTIMATE. Unset means the provider's default model. */
export const taskModelEnv = (provider: ProviderId, task: AiTask) => `${provider.toUpperCase()}_MODEL_${task.toUpperCase()}`;

/** The providers that may serve a task, in the order they are tried. */
export function routeTask(task: AiTask, providers: ModelProvider[], opts: RouteOptions): Route[] {
  const policy = AI_TASK_POLICIES[task];
  const able = providers.filter(
    (p) =>
      p.configured() &&
      (policy.mode === "stream" ? p.capabilities.streaming : p.capabilities.structuredOutput) &&
      (!opts.needsImages || p.capabilities.images),
  );
  const rank = (p: ModelProvider) => (p.id === opts.preferred ? -1 : PROVIDER_ORDER.indexOf(p.id));
  const ordered = [...able].sort((a, b) => rank(a) - rank(b));
  return (policy.failover ? ordered : ordered.slice(0, 1)).map((provider) => ({
    provider,
    model: opts.env[taskModelEnv(provider.id, task)]?.trim() || provider.defaultModel,
  }));
}

/** A provider outage, overload or timeout is worth trying elsewhere; a bad request or a malformed answer is not. */
export function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status >= 500 || err.status === 429;
  return !(err instanceof SyntaxError);
}
