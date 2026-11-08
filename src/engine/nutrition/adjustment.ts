import { evaluateAdaptivePlan, evaluateMonthlyPlan, type AdaptiveEvaluation } from "@/calculations/review";
import type { AppState, LocalDate } from "@/lib/types";

/** The weekly and monthly reviews the app already shows. Neither one changes a saved plan. */
export function decideNutritionAdjustment(state: AppState, today: LocalDate): { weekly: AdaptiveEvaluation; monthly: AdaptiveEvaluation } {
  return { weekly: evaluateAdaptivePlan(state, today), monthly: evaluateMonthlyPlan(state, today) };
}
