import "server-only";
import { hasProviderKey } from "../../ai";
import { GEMINI_MODEL, geminiJson, geminiStream } from "../../gemini";
import type { ModelProvider } from "../interfaces/model-provider";

export const geminiProvider: ModelProvider = {
  id: "gemini",
  defaultModel: GEMINI_MODEL,
  configured: () => hasProviderKey("gemini"),
  capabilities: { images: true, streaming: true, structuredOutput: true },
  json: (opts) => geminiJson(opts),
  stream: (opts) => geminiStream(opts),
};
