import type { AiProvider } from "../ai";
import type { EngineRegistry } from "@/engine/workout";
import { ENGINE_FOR } from "./orchestrator";
import { GATEWAY_VERSION, REQUEST_TYPES, type RequestType } from "./request";

export interface GatewayStatus {
  gateway_version: number;
  model: { available: boolean; providers: AiProvider[] };
  request_types: { type: RequestType; available: boolean }[];
  decision_history: boolean;
  knowledge_base: boolean;
}

/** What the gateway can serve right now. Names providers, never keys or environment variables. */
export function gatewayStatus(registry: EngineRegistry, providers: AiProvider[]): GatewayStatus {
  return {
    gateway_version: GATEWAY_VERSION,
    model: { available: providers.length > 0, providers },
    request_types: REQUEST_TYPES.map((type) => {
      const engine = ENGINE_FOR[type];
      return { type, available: engine != null && registry.get(engine) != null };
    }),
    decision_history: false,
    knowledge_base: false,
  };
}
