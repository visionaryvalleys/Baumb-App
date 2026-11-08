export interface TrainingSignal {
  source: "progression" | "recovery" | "nutrition" | "performance";
  code: string;
  /** True only when the underlying log is present. A missing log is not evidence. */
  reliable: boolean;
}

export interface TrainingHypothesis {
  id: "recovery" | "fuel" | "training" | "unknown";
  /** 1 is the first thing worth checking. A lower number is not a cause. */
  rank: number;
  note: string;
}

/**
 * Lists what was observed and which explanations are worth checking.
 * A drop in performance is never blamed on food unless intake was actually logged.
 */
export function readSignals(input: {
  performanceDirection: "up" | "down" | "same" | "first" | null;
  readiness: "good" | "reduced" | "poor" | "unknown";
  lowFuel: boolean | null;
  loggedDays: number;
}): { observations: TrainingSignal[]; hypotheses: TrainingHypothesis[] } {
  const observations: TrainingSignal[] = [];
  if (input.performanceDirection) observations.push({ source: "performance", code: input.performanceDirection, reliable: input.performanceDirection !== "first" });
  observations.push({ source: "recovery", code: input.readiness, reliable: input.readiness !== "unknown" });
  observations.push({ source: "nutrition", code: input.lowFuel == null ? "unlogged" : input.lowFuel ? "low_fuel" : "fed", reliable: input.lowFuel != null && input.loggedDays > 0 });

  if (input.performanceDirection !== "down") return { observations, hypotheses: [] };

  const hypotheses: TrainingHypothesis[] = [];
  if (input.readiness === "poor" || input.readiness === "reduced") hypotheses.push({ id: "recovery", rank: 1, note: "Readiness was already low, so check sleep and the last session before changing food." });
  if (input.lowFuel === true && input.loggedDays >= 3) hypotheses.push({ id: "fuel", rank: hypotheses.length + 1, note: "Logged intake was under target. That can be checked. It is not proof that food caused the drop." });
  if (input.lowFuel == null || input.loggedDays === 0) hypotheses.push({ id: "unknown", rank: hypotheses.length + 1, note: "Food was not logged, so nutrition cannot be used to explain this." });
  hypotheses.push({ id: "training", rank: hypotheses.length + 1, note: "The sessions themselves can explain a drop: load, reps, technique, or time away." });
  return { observations, hypotheses };
}
