import "server-only";
import { hasProviderKey } from "../../ai";
import { OPENAI_MODEL, openaiJson, openaiStream } from "../../openai";
import type { ModelProvider } from "../interfaces/model-provider";

export const openaiProvider: ModelProvider = {
  id: "openai",
  defaultModel: OPENAI_MODEL,
  configured: () => hasProviderKey("openai"),
  capabilities: { images: true, streaming: true, structuredOutput: true },
  json: (opts) => openaiJson(opts),
  stream: (opts) => openaiStream(opts),
};
