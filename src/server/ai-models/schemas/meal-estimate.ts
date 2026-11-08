/** One meal split into the foods that are there, with nutrition for each portion. */
export const MEAL_ESTIMATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          grams: { type: "number" },
          calories: { type: "number" },
          proteinG: { type: "number" },
          carbsG: { type: "number" },
          fatG: { type: "number" },
          fiberG: { type: "number" },
        },
        required: ["name", "grams", "calories", "proteinG", "carbsG", "fatG", "fiberG"],
      },
    },
    note: { type: "string" },
  },
  required: ["items", "note"],
};
