import type { AiJsonOptions, AiProvider, AiStreamOptions, TokenUsage } from "../../ai";

export type ProviderId = AiProvider;
export type { TokenUsage };

/** One model vendor behind a common shape. Business code never imports a provider directly; it names a task. */
export interface ModelProvider {
  id: ProviderId;
  /** Used when a task doesn't name a model for this provider. */
  defaultModel: string;
  /** True when the server holds this provider's key. */
  configured(): boolean;
  capabilities: { images: boolean; streaming: boolean; structuredOutput: boolean };
  json<T>(opts: AiJsonOptions & { model: string }): Promise<T>;
  stream(opts: AiStreamOptions & { model: string }): Promise<ReadableStream<Uint8Array>>;
}
