import type { AiImage, ChatMessage } from "../../ai";
import { HttpError } from "../../http";
import type { ModelProvider, ProviderId, TokenUsage } from "../interfaces/model-provider";
import { AI_TASK_POLICIES, type AiTask, type TaskPolicy } from "../tasks";
import { type Route, isRetryable, routeTask } from "./model-router";
import { NO_USAGE, type UsageLimits, type UsageStore, addUsage, errorCode } from "./usage";

/** Who a call is made for. `userId` comes from the session; null for shared work such as food lookup. */
export interface AiCaller {
  userId: string | null;
  aiConsent: boolean;
}

export interface JsonInput {
  system: string;
  prompt: string;
  image?: AiImage;
}

export interface StreamInput {
  system: string;
  context?: string;
  messages: ChatMessage[];
  signal: AbortSignal;
}

export interface ModelRun<T> {
  value: T;
  provider: ProviderId;
  model: string;
  /** Providers tried before this one answered. */
  failedOver: ProviderId[];
}

export type StreamRun = Omit<ModelRun<unknown>, "value"> & { stream: ReadableStream<Uint8Array> };

export interface ExecutorDeps {
  providers: ModelProvider[];
  preferred(): ProviderId | null;
  usage: UsageStore;
  limits(): UsageLimits;
  env: Record<string, string | undefined>;
  now(): number;
}

export const CONSENT_REQUIRED = "ai_consent_required";

/** Calls `done` once, when the stream ends, fails or is cancelled. */
function onFinished(stream: ReadableStream<Uint8Array>, done: () => void): ReadableStream<Uint8Array> {
  const reader = stream.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done: ended } = await reader.read();
        if (ended) {
          done();
          controller.close();
        } else controller.enqueue(value);
      } catch (err) {
        done();
        controller.error(err);
      }
    },
    cancel(reason) {
      done();
      return reader.cancel(reason);
    },
  });
}

/**
 * The only way business code reaches a model. It names a task; this checks consent, picks the provider and model,
 * applies the shared limits, enforces the task's schema, tokens and timeout, fails over on outages, and records usage.
 */
export function createModelExecutor(deps: ExecutorDeps) {
  function plan(task: AiTask, caller: AiCaller, mode: TaskPolicy["mode"], needsImages: boolean): { policy: TaskPolicy; routes: Route[] } {
    const policy = AI_TASK_POLICIES[task];
    if (policy.mode !== mode) throw new Error(`${task} is a ${policy.mode} task`);
    if (policy.personalData && !caller.aiConsent) throw new HttpError(403, "Allow Ostin to use AI with your data first.", CONSENT_REQUIRED);
    const routes = routeTask(task, deps.providers, { preferred: deps.preferred(), needsImages, env: deps.env });
    if (!routes.length) throw new HttpError(503, "Ostin's AI isn't available right now.");
    return { policy, routes };
  }

  /** Usage across attempts: a failed attempt can still have spent tokens. */
  function meter() {
    let spent = NO_USAGE;
    let current = NO_USAGE;
    return {
      onUsage: (u: TokenUsage) => {
        current = u;
      },
      endAttempt() {
        spent = addUsage(spent, current);
        current = NO_USAGE;
      },
      total: () => addUsage(spent, current),
    };
  }

  return {
    /** Whether any configured provider can serve the task right now. */
    available(task: AiTask, needsImages = false): boolean {
      return routeTask(task, deps.providers, { preferred: deps.preferred(), needsImages, env: deps.env }).length > 0;
    },

    /** Configured providers in the order they would be tried. */
    providers(): ProviderId[] {
      return routeTask("food_lookup", deps.providers, { preferred: deps.preferred(), needsImages: false, env: deps.env }).map((r) => r.provider.id);
    },

    async json<T>(task: AiTask, input: JsonInput, caller: AiCaller): Promise<ModelRun<T>> {
      const { policy, routes } = plan(task, caller, "json", Boolean(input.image));
      const ticket = await deps.usage.reserve(task, caller.userId, policy.userLimit, deps.limits());
      const started = deps.now();
      const usage = meter();
      const failedOver: ProviderId[] = [];
      let last: unknown;
      for (const route of routes) {
        try {
          const value = await route.provider.json<T>({
            system: input.system,
            prompt: input.prompt,
            image: input.image,
            schema: policy.schema!,
            maxTokens: policy.maxOutputTokens,
            effort: policy.effort,
            timeoutMs: policy.timeoutMs,
            cacheKey: policy.cacheKey,
            model: route.model,
            onUsage: usage.onUsage,
          });
          usage.endAttempt();
          await deps.usage.finish(ticket, { status: "ok", provider: route.provider.id, model: route.model, failedOver, usage: usage.total(), latencyMs: deps.now() - started, error: null });
          return { value, provider: route.provider.id, model: route.model, failedOver };
        } catch (err) {
          usage.endAttempt();
          last = err;
          if (!isRetryable(err)) break;
          failedOver.push(route.provider.id);
        }
      }
      await deps.usage.finish(ticket, { status: "failed", provider: null, model: null, failedOver, usage: usage.total(), latencyMs: deps.now() - started, error: errorCode(last) });
      throw last;
    },

    /** Fails over only before the first text; once an answer is streaming it stays with that provider. */
    async stream(task: AiTask, input: StreamInput, caller: AiCaller): Promise<StreamRun> {
      const { policy, routes } = plan(task, caller, "stream", false);
      const ticket = await deps.usage.reserve(task, caller.userId, policy.userLimit, deps.limits());
      const started = deps.now();
      const usage = meter();
      const failedOver: ProviderId[] = [];
      let last: unknown;
      for (const route of routes) {
        try {
          const stream = await route.provider.stream({
            system: input.system,
            context: input.context,
            messages: input.messages,
            maxTokens: policy.maxOutputTokens,
            effort: policy.effort,
            signal: input.signal,
            timeoutMs: policy.timeoutMs,
            cacheKey: policy.cacheKey,
            model: route.model,
            onUsage: usage.onUsage,
          });
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            void deps.usage.finish(ticket, { status: "ok", provider: route.provider.id, model: route.model, failedOver, usage: usage.total(), latencyMs: deps.now() - started, error: null });
          };
          return { stream: onFinished(stream, done), provider: route.provider.id, model: route.model, failedOver };
        } catch (err) {
          usage.endAttempt();
          last = err;
          if (input.signal.aborted || !isRetryable(err)) break;
          failedOver.push(route.provider.id);
        }
      }
      await deps.usage.finish(ticket, { status: "failed", provider: null, model: null, failedOver, usage: usage.total(), latencyMs: deps.now() - started, error: errorCode(last) });
      throw last;
    },
  };
}

export type ModelExecutor = ReturnType<typeof createModelExecutor>;
