import { vi } from "vitest";
import type { ModelProvider, ProviderId } from "./interfaces/model-provider";
import type { UsageRecord, UsageStore } from "./services/usage";

type JsonCall = Parameters<ModelProvider["json"]>[0];
type StreamCall = Parameters<ModelProvider["stream"]>[0];

export function fakeProvider(
  id: ProviderId,
  impl: { json?: (opts: JsonCall) => Promise<unknown>; stream?: (opts: StreamCall) => Promise<ReadableStream<Uint8Array>> } = {},
  configured = true,
) {
  const json = vi.fn(impl.json ?? (async () => ({})));
  const stream = vi.fn(impl.stream ?? (async () => textStream(["hi"])));
  const provider: ModelProvider = {
    id,
    defaultModel: `${id}-default`,
    configured: () => configured,
    capabilities: { images: true, streaming: true, structuredOutput: true },
    json: json as unknown as ModelProvider["json"],
    stream,
  };
  return { provider, json, stream };
}

export function textStream(parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const p of parts) controller.enqueue(encoder.encode(p));
      controller.close();
    },
  });
}

export function memoryUsage(opts: { refuse?: Error } = {}) {
  const finished: { ticket: string | null; record: UsageRecord }[] = [];
  const reserve = vi.fn<UsageStore["reserve"]>(async () => {
    if (opts.refuse) throw opts.refuse;
    return "ticket-1";
  });
  const store: UsageStore = {
    reserve,
    finish: async (ticket, record) => {
      finished.push({ ticket, record });
    },
  };
  return { store, reserve, finished };
}
