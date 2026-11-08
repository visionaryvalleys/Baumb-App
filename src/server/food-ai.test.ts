import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Food } from "@/lib/types";

vi.mock("server-only", () => ({}));

const idli: Food = {
  id: "nin-idli",
  name: "Idli",
  category: "Breakfast",
  aliases: ["idli", "idly"],
  per100g: { calories: 150, proteinG: 5.2, carbsG: 31.5, fatG: 0.4, fiberG: 2.6 },
  servings: [{ id: "serving", label: "1 idli", grams: 50 }],
  priority: 2,
};

const queries: string[] = [];
vi.mock("./db", () => ({
  query: async (text: string) => {
    queries.push(text);
    if (text.includes("FROM food_keys")) return [];
    if (!text.includes("INSERT INTO foods")) return [];
    return [{ Id: "ai-paneer-tikka", Name: "Paneer tikka", Aliases: "", Category: "Snacks", Calories: 250, ProteinG: 15, CarbsG: 6, FatG: 18, FiberG: 1.5, ServingsJson: '[{"id":"s1","label":"1 piece","grams":30}]', Source: "AI", Priority: 1 }];
  },
  isUniqueViolation: () => false,
  isMissingRelation: () => false,
}));

vi.mock("./foods", async () => ({
  AI_FOOD_PREFIX: "ai-",
  FOOD_COLUMNS: "Id, Name, Aliases, Category, Calories, ProteinG, CarbsG, FatG, FiberG, ServingsJson, Source, Priority",
  FOOD_JOIN_COLUMNS: "f.Id",
  getFoodCatalogue: async () => [idli],
  toFood: (r: Record<string, unknown>) => ({ id: r.Id, name: r.Name, aliases: [], category: r.Category, per100g: { calories: r.Calories, proteinG: r.ProteinG, carbsG: r.CarbsG, fatG: r.FatG, fiberG: r.FiberG }, servings: JSON.parse(r.ServingsJson as string), source: r.Source, priority: r.Priority }),
}));

const aiJson = vi.fn();
vi.mock("./ai", () => ({ aiEnabled: () => true }));
vi.mock("./ai-models", () => ({ models: { json: async (...args: unknown[]) => ({ value: await aiJson(...args), provider: "gemini", model: "test-model", failedOver: [] }) } }));

const { resolveFoods } = await import("./food-ai");

const blank = { databaseId: "", name: "", category: "", aliases: [], per100g: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, alcoholG: 0 }, servings: [], confidence: "high", reference: "" };

function answer(items: object[]) {
  aiJson.mockImplementation(async () => {
    await new Promise((r) => setTimeout(r, 20));
    return { items };
  });
}

beforeEach(() => {
  aiJson.mockReset();
  queries.length = 0;
});

describe("resolveFoods", () => {
  it("makes one AI call when many users type the same food at once, then serves it from memory", async () => {
    answer([{ ...blank, key: "idli", kind: "new", name: "Idli", category: "Breakfast", per100g: { calories: 150, proteinG: 5.2, carbsG: 31.5, fatG: 0.4, fiberG: 2.6, alcoholG: 0 }, servings: [{ label: "1 piece", grams: 50 }], reference: "IFCT 2017" }]);
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => resolveFoods([i % 2 ? "idlis" : "Idli"])));
    expect(aiJson).toHaveBeenCalledTimes(1);
    expect(results.every((r) => r[0].status === "estimated" && r[0].food?.name === "Idli")).toBe(true);
    expect(queries.some((q) => q.includes("INSERT"))).toBe(false);

    const again = await resolveFoods(["idli"]);
    expect(again[0].status).toBe("estimated");
    expect(aiJson).toHaveBeenCalledTimes(1);
  });

  it("batches different new foods into one AI call and does not write them to the database", async () => {
    answer([
      {
        ...blank,
        key: "paneer tikka",
        kind: "new",
        name: "Paneer tikka",
        category: "Snacks",
        per100g: { calories: 250, proteinG: 15, carbsG: 6, fatG: 18, fiberG: 1.5, alcoholG: 0 },
        servings: [{ label: "1 piece", grams: 30 }],
        reference: "IFCT 2017",
      },
      { ...blank, key: "asdfgh", kind: "not_food" },
    ]);
    const [a, b] = await Promise.all([resolveFoods(["paneer tikka"]), resolveFoods(["asdfgh"])]);
    expect(aiJson).toHaveBeenCalledTimes(1);
    expect(a[0]).toMatchObject({ status: "estimated", food: { id: "ai-paneer-tikka", name: "Paneer tikka" } });
    expect(queries.some((q) => q.includes("INSERT"))).toBe(false);
    expect(b[0]).toMatchObject({ status: "not_food", food: null });
  });

  it("never stores AI numbers that fail validation", async () => {
    answer([{ ...blank, key: "mystery curry", kind: "new", name: "Mystery curry", per100g: { calories: 900, proteinG: 1, carbsG: 1, fatG: 1, fiberG: 0, alcoholG: 0 }, servings: [{ label: "1 katori", grams: 150 }] }]);
    const [r] = await resolveFoods(["mystery curry"]);
    expect(r.status).toBe("unavailable");
    expect(queries.some((q) => q.includes("INSERT INTO foods"))).toBe(false);
  });

  it("reuses the answer for every spelling of a food already resolved above", async () => {
    const [r] = await resolveFoods(["idlis"]);
    expect(r.key).toBe("idli");
    expect(r.status).toBe("estimated");
    expect(aiJson).not.toHaveBeenCalled();
  });

  it("never asks the model for someone who hasn't allowed AI", async () => {
    const [r] = await resolveFoods(["sabudana khichdi"], false);
    expect(r.status).toBe("unavailable");
    expect(aiJson).not.toHaveBeenCalled();
  });
});
