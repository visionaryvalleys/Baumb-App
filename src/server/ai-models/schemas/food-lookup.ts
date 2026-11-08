export const FOOD_NUTRIENTS = ["calories", "proteinG", "carbsG", "fatG", "fiberG", "alcoholG"] as const;

/** For each typed food phrase: an existing database food, a new food per 100 g, or not a food. */
export const FOOD_LOOKUP_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "kind", "databaseId", "name", "category", "aliases", "per100g", "servings", "confidence", "reference"],
        properties: {
          key: { type: "string" },
          kind: { type: "string", enum: ["database", "new", "not_food"] },
          databaseId: { type: "string" },
          name: { type: "string" },
          category: { type: "string" },
          aliases: { type: "array", items: { type: "string" } },
          per100g: { type: "object", additionalProperties: false, required: [...FOOD_NUTRIENTS], properties: Object.fromEntries(FOOD_NUTRIENTS.map((n) => [n, { type: "number" }])) },
          servings: {
            type: "array",
            items: { type: "object", additionalProperties: false, required: ["label", "grams"], properties: { label: { type: "string" }, grams: { type: "number" } } },
          },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          reference: { type: "string" },
        },
      },
    },
  },
};
