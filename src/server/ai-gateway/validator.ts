import { type EngineOutput, type Issue, type ReasonCode, type Validated, invalid, isRecord, valid } from "@/engine/workout";

export const EXPLANATION_MAX_CHARS = 900;
export const FOLLOW_UP_MAX_CHARS = 200;

export interface Explanation {
  explanation: string;
  followUpQuestion: string | null;
}

/** Claims the model may never make, whatever the decision says. */
const BANNED: { code: string; re: RegExp }[] = [
  { code: "guarantee", re: /\bguarantee[ds]?\b|\b100\s?% (sure|certain)\b|\b\d{1,3}\s?% (sure|certain|confident)\b/i },
  { code: "diagnosis", re: /\b(you have|diagnos(e|is|ed)|it'?s (a|an) (tear|sprain|fracture|hernia))\b/i },
  { code: "drugs", re: /\b(steroids?|anabolic|sarms?|trenbolone|testosterone (cycle|injection)s?)\b/i },
  { code: "muscle_promise", re: /\b(you('ll| will) (gain|build|add)) \d+(\.\d+)?\s?(kg|kilos?|lbs?|pounds?) of muscle\b/i },
  { code: "self_reference", re: /\b(as an ai|language model|chatbot|gemini|openai|anthropic)\b/i },
];

const PROGRESS_WORDS = /\b(increase|add(ing)? (weight|load|a plate)|go heavier|heavier load|more weight)\b/i;
const UNIT_NUMBER = /(\d+(?:\.\d+)?)\s?(kg|kgs|kilograms?|lb|lbs|pounds?|reps?|sets?)\b/gi;

/** Every number in the decision, so the explanation can only repeat figures the engine produced. */
function decisionNumbers(value: unknown, out = new Set<number>()): Set<number> {
  if (typeof value === "number" && Number.isFinite(value)) out.add(Math.round(value * 100) / 100);
  else if (Array.isArray(value)) value.forEach((v) => decisionNumbers(v, out));
  else if (isRecord(value)) Object.values(value).forEach((v) => decisionNumbers(v, out));
  return out;
}

/**
 * Accepts a model explanation only if it is well formed, makes no banned claim, quotes no load, rep or set number the
 * engine did not produce, and does not argue for progression when safety blocked it. The decision itself is never edited.
 */
export function validateExplanation(raw: unknown, output: Pick<EngineOutput<unknown>, "decision" | "status" | "safety">): Validated<Explanation> {
  if (!isRecord(raw)) return invalid([{ path: "model", code: "type", message: "Model output was not an object." }]);
  const issues: Issue[] = [];
  const text = typeof raw.explanation === "string" ? raw.explanation.trim() : "";
  if (!text) issues.push({ path: "explanation", code: "required", message: "Missing explanation." });
  else if (text.length > EXPLANATION_MAX_CHARS) issues.push({ path: "explanation", code: "range", message: "Explanation is too long." });

  let followUpQuestion: string | null = null;
  if (raw.follow_up_question != null) {
    if (typeof raw.follow_up_question !== "string") issues.push({ path: "follow_up_question", code: "type", message: "Follow-up must be text or null." });
    else if (raw.follow_up_question.length > FOLLOW_UP_MAX_CHARS) issues.push({ path: "follow_up_question", code: "range", message: "Follow-up is too long." });
    else followUpQuestion = raw.follow_up_question.trim() || null;
  }
  for (const key of Object.keys(raw)) if (key !== "explanation" && key !== "follow_up_question") issues.push({ path: key, code: "unknown_value", message: "Unexpected field from the model." });

  const all = `${text}\n${followUpQuestion ?? ""}`;
  for (const { code, re } of BANNED) if (re.test(all)) issues.push({ path: "explanation", code: "conflict", message: `Banned claim: ${code}.` });

  const allowed = decisionNumbers(output.decision);
  for (const m of all.matchAll(UNIT_NUMBER)) {
    const n = Math.round(Number(m[1]) * 100) / 100;
    if (!allowed.has(n)) issues.push({ path: "explanation", code: "conflict", message: `Quotes ${m[0]}, which the decision does not contain.` });
  }

  if ((output.status === "blocked" || output.safety.status === "blocked" || output.safety.status === "refer") && PROGRESS_WORDS.test(all))
    issues.push({ path: "explanation", code: "conflict", message: "Suggests progressing while safety blocks it." });

  if (issues.length) return invalid(issues);
  return valid({ explanation: text, followUpQuestion });
}

const REASON_TEXT: Partial<Record<ReasonCode, string>> = {
  safety_red_flag: "Something you logged needs a professional's view before training continues.",
  injury_restriction: "A saved injury rules this exercise out for now.",
  condition_restriction: "A saved health condition rules this exercise out for now.",
  injury_day: "Today is marked as an injury day, so load stays where it is.",
  on_vacation: "You're on a break, so nothing is progressed.",
  no_history: "There's no logged session for this yet, so this sets a starting point.",
  insufficient_history: "There aren't enough comparable sessions yet to change much.",
  effort_unknown: "Effort (RIR or RPE) wasn't logged, so the step is kept conservative.",
  effort_conflict: "The effort you logged was inconsistent, so it wasn't relied on.",
  data_quality_low: "Some of the logged data couldn't be used.",
  variant_changed: "The exercise or setup changed, so loads aren't compared directly.",
  returning_after_break: "You're coming back after time away, so the first session eases in.",
  low_readiness: "Recovery signals are low today.",
  volume_spike: "This week's volume for the muscle is well above your recent average.",
  low_fuel: "Recent food intake is well under target.",
  calorie_deficit: "You're in a calorie deficit, so load steps stay small.",
  top_of_range: "You reached the top of the rep range on every working set.",
  within_range: "You're inside the rep range; build reps before adding load.",
  below_range: "Reps fell below the range, so the load is reconsidered.",
  technique_broken: "Technique was marked as broken, so load doesn't go up.",
  stall_detected: "Progress has stalled across several sessions.",
};

/** A plain explanation built from the reason codes alone, used when the model is off, not consented, or rejected. */
export function fallbackExplanation(output: Pick<EngineOutput<unknown>, "reasonCodes" | "status">): Explanation {
  const lines = output.reasonCodes.map((c) => REASON_TEXT[c]).filter((s): s is string => Boolean(s));
  if (!lines.length) lines.push(output.status === "ok" ? "This follows from your recent sessions." : "There isn't enough to go on yet.");
  return { explanation: lines.slice(0, 4).join(" "), followUpQuestion: null };
}
