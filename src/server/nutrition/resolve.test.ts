import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodRecord } from "@/lib/food-db";
import type { Food } from "@/lib/types";

vi.mock("server-only", () => ({}));

const idliRecord: FoodRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  legacyId: "nin-idli",
  name: "Idli",
  group: "Breakfast",
  state: "cooked",
  basis: "per_100_g",
  densityGPerMl: null,
  owner: "shared",
  status: "active",
  source: { id: "nin-dgi2011", name: "DGI 2011", ref: "DGI" },
  quality: "provisional",
  facts: [],
  per100: { energy_kcal: "150", protein_g: "5.2", carbohydrate_g: "31.5", fat_g: "0.4", fibre_g: "2.6" },
  portions: [{ id: "p1", label: "1 idli", unitCode: "idli", grams: "50", state: "cooked", method: "reference_table", confidence: "provisional" }],
  aliases: ["Idli", "idly"],
  notes: null,
  updatedAt: "2026-11-11T00:00:00.000Z",
};

const aiFood: Food = {
  id: "ai-pesarattu",
  name: "Pesarattu",
  category: "Breakfast",
  aliases: ["pesarattu dosa"],
  per100g: { calories: 160, proteinG: 7, carbsG: 24, fatG: 3.5, fiberG: 3 },
  servings: [{ id: "s1", label: "1 piece", grams: 90 }],
  source: "IFCT 2017",
};

const findFoodsByKey = vi.fn();
const saveAiProposal = vi.fn();
const resolveFoods = vi.fn();
vi.mock("./foods", async () => ({
  findFoodsByKey: (...args: unknown[]) => findFoodsByKey(...args),
  saveAiProposal: (...args: unknown[]) => saveAiProposal(...args),
  toLegacyFood: (r: FoodRecord) => ({ id: r.id, name: r.name, category: r.group, per100g: { calories: 150, proteinG: 5.2, carbsG: 31.5, fatG: 0.4, fiberG: 2.6 }, servings: [] }),
}));
vi.mock("../ai", () => ({ aiEnabled: () => true }));
vi.mock("../food-ai", () => ({ resolveFoods: (...args: unknown[]) => resolveFoods(...args) }));

const { resolvePhrases } = await import("./resolve");
const user = { id: "22222222-2222-4222-8222-222222222222", aiConsent: true };

beforeEach(() => {
  findFoodsByKey.mockReset();
  saveAiProposal.mockReset();
  resolveFoods.mockReset();
});

describe("resolvePhrases", () => {
  it("answers from the database and never calls the model for a phrase it knows", async () => {
    findFoodsByKey.mockResolvedValue(new Map([["idli", idliRecord]]));
    const [r] = await resolvePhrases(user, ["Idlis"]);
    expect(r).toMatchObject({ key: "idli", status: "matched", record: { id: idliRecord.id } });
    expect(r.food?.id).toBe(idliRecord.id);
    expect(resolveFoods).not.toHaveBeenCalled();
  });

  it("sends only the misses to the model and keeps each answer as a provisional food for this person", async () => {
    findFoodsByKey.mockResolvedValue(new Map([["idli", idliRecord]]));
    resolveFoods.mockResolvedValue([{ key: "pesarattu", status: "estimated", food: aiFood }]);
    const saved: FoodRecord = { ...idliRecord, id: "33333333-3333-4333-8333-333333333333", legacyId: null, name: "Pesarattu", owner: "mine", status: "provisional", source: { id: "ai", name: "AI", ref: "IFCT 2017" } };
    saveAiProposal.mockResolvedValue(saved);

    const results = await resolvePhrases(user, ["idli", "pesarattu"]);
    expect(resolveFoods).toHaveBeenCalledWith(["pesarattu"], true);
    expect(saveAiProposal).toHaveBeenCalledWith(user.id, "pesarattu", aiFood);
    expect(results.map((r) => [r.key, r.status, r.record?.status])).toEqual([
      ["idli", "matched", "active"],
      ["pesarattu", "estimated", "provisional"],
    ]);
  });

  it("does not call the model when the person has not allowed AI", async () => {
    findFoodsByKey.mockResolvedValue(new Map());
    const [r] = await resolvePhrases({ ...user, aiConsent: false }, ["pesarattu"]);
    expect(r.status).toBe("unavailable");
    expect(resolveFoods).not.toHaveBeenCalled();
  });

  it("still returns the estimate when saving it fails, and reports not_food and timeouts as they are", async () => {
    findFoodsByKey.mockResolvedValue(new Map());
    resolveFoods.mockResolvedValue([
      { key: "pesarattu", status: "estimated", food: aiFood },
      { key: "table", status: "not_food", food: null },
      { key: "mystery curry", status: "unavailable", food: null },
    ]);
    saveAiProposal.mockRejectedValue(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const results = await resolvePhrases(user, ["pesarattu", "table", "mystery curry"]);
    expect(results.map((r) => [r.key, r.status, r.record])).toEqual([
      ["pesarattu", "estimated", null],
      ["table", "not_food", null],
      ["mystery curry", "unavailable", null],
    ]);
    expect(results[0].food?.name).toBe("Pesarattu");
    warn.mockRestore();
  });
});
