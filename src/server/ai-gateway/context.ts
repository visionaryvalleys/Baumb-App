import { type NormalizedWorkout, type WorkoutUserContext, buildWorkoutUserContext, contextDateFor, isRecord, readWorkouts } from "@/engine/workout";
import type { GatewayRequest } from "./request";

export type LoadedContext =
  | { ok: true; context: WorkoutUserContext; revision: number | null; aiConsent: boolean; session: NormalizedWorkout | null }
  | { ok: false; reason: "no_journal" | "encrypted" | "invalid_journal" | "session_not_found" };

/**
 * Turns the stored journal into the context an engine reads. The session named in the request must be one of this
 * person's own workouts; a requested date later than today is ignored.
 */
export function prepareContext(journal: unknown, revision: number | null, aiConsent: boolean, request: GatewayRequest, now: number): LoadedContext {
  if (journal == null) return { ok: false, reason: "no_journal" };
  const today = contextDateFor(journal, now);
  let session: NormalizedWorkout | null = null;
  if (request.context.sessionId) {
    const all = isRecord(journal) ? readWorkouts(journal.workouts).workouts : [];
    session = all.find((w) => w.id === request.context.sessionId) ?? null;
    if (!session) return { ok: false, reason: "session_not_found" };
  }
  const requested = request.context.date ?? session?.date ?? null;
  const asOf = requested && requested <= today ? requested : today;
  const built = buildWorkoutUserContext(journal, { asOf });
  if (!built.ok) return { ok: false, reason: built.reason === "encrypted" ? "encrypted" : "invalid_journal" };
  return { ok: true, context: built.context, revision, aiConsent, session };
}
