import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { nutritionEngines, workoutEngines } from "@/engine/workout/engines";
import { createEngineRegistry } from "@/engine/workout";
import { models } from "../ai-models";
import { HttpError } from "../http";
import { limitPerUser } from "../limits";
import { loadGatewayContext } from "./context-loader";
import { type AuditEvent, GatewayError, type GatewayModel, type GatewayResponse, type OrchestratorDeps, orchestrate } from "./orchestrator";
import { REQUEST_MAX_BYTES, validateGatewayRequest } from "./request";
import { type GatewayStatus, gatewayStatus } from "./status";

export { REQUEST_MAX_BYTES };
export type { GatewayResponse, GatewayStatus };

/** Workout and nutrition engines. Each one calls the same function the phone already uses. */
const registry = createEngineRegistry([...workoutEngines, ...nutritionEngines]);

/**
 * One structured log line per request, with no message text and a one-way reference instead of the user id.
 * The model call itself is recorded by the model layer; this covers the engine side until decisions are stored.
 */
function logAudit(event: AuditEvent) {
  const { userId, ...rest } = event;
  const userRef = createHash("sha256").update(userId).digest("hex").slice(0, 16);
  console.info(`[ai-gateway] ${JSON.stringify({ ...rest, userRef })}`);
}

const explainModel: GatewayModel = {
  available: () => models.available("workout_explanation"),
  json: (input, caller) => models.json("workout_explanation", input, caller),
};

function deps(): OrchestratorDeps {
  return { registry, loadContext: loadGatewayContext, model: explainModel, audit: logAudit, newId: randomUUID, now: Date.now };
}

/** The single entry for AI requests. `user` must come from `getSessionUser()`, never from the request. */
export async function handleGatewayRequest(user: { id: string }, raw: unknown): Promise<GatewayResponse> {
  const parsed = validateGatewayRequest(raw);
  if (!parsed.ok) throw new HttpError(400, parsed.issues[0]?.message ?? "Invalid request.");
  await limitPerUser(`ai-gw:${user.id}`, 20, 60_000, "You're asking very quickly. Wait a minute and try again.");
  await limitPerUser(`ai-gw-day:${user.id}`, 300, 86_400_000, "You've reached today's limit. It resets tomorrow.");
  try {
    return await orchestrate(user, parsed.value, deps());
  } catch (err) {
    if (err instanceof GatewayError) throw new HttpError(err.status, err.message);
    throw err;
  }
}

export function currentGatewayStatus(): GatewayStatus {
  return gatewayStatus(registry, models.providers());
}
