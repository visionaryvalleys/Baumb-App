/** Structured output the model must return when it explains a decision the engine has already made. */
export const WORKOUT_EXPLANATION_SCHEMA = {
  type: "object",
  properties: {
    explanation: { type: "string", description: "Two to four short sentences explaining the decision to the person, in plain words." },
    follow_up_question: { type: ["string", "null"], description: "One question that would raise confidence, or null." },
  },
  required: ["explanation", "follow_up_question"],
  additionalProperties: false,
} as const;
