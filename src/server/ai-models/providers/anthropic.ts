import "server-only";
import { hasProviderKey } from "../../ai";
import { AI_MODEL, claudeJson, claudeStream } from "../../anthropic";
import type { ModelProvider } from "../interfaces/model-provider";

export const anthropicProvider: ModelProvider = {
  id: "anthropic",
  defaultModel: AI_MODEL,
  configured: () => hasProviderKey("anthropic"),
  capabilities: { images: true, streaming: true, structuredOutput: true },
  json: (opts) => claudeJson(opts),
  stream: (opts) => claudeStream(opts),
};
