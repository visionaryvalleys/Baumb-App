import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodRecord } from "@/lib/food-db";
import { HttpError } from "../http";

vi.mock("server-only", () => ({}));

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RICE = "11111111-1111-4111-8111-111111111111";
const DAL = "22222222-2222-4222-8222-222222222222";
const OIL = "33333333-3333-4333-8333-333333333333";
const PENDING = "44444444-4444-4444-8444-444444444444";

const food = (id: string, name: string, per100: FoodRecord["per100"], extra: Partial<FoodRecord> = {}): FoodRecord => ({
  id,
  legacyId: null,
  name,
  group: null,
  state: "raw",
  basis: "per_100_g",
  densityGPerMl: null,
  owner: "shared",
  status: "active",
  source: { id: "ifct2017", name: "IFCT 2017", ref: null },
  quality: "verified",
  facts: Object.entries(per100).map(([code, value]) => ({ id: `fact-${id.slice(0, 2)}-${code}`, code: code as keyof FoodRecord["per100"], valuePer100: value!, basis: "per_100_g" as const, method: "analysed" as const, quality: "verified" as const, carbohydrateBasis: null })),
  per100,
  portions: [],
  aliases: [name],
  notes: null,
  updatedAt: "2026-11-11T00:00:00.000Z",
  ...extra,
});

const foods = new Map<string, FoodRecord>([
  [RICE, food(RICE, "Rice, raw", { energy_kcal: "356", protein_g: "7.9", carbohydrate_g: "78.2", fat_g: "0.5", fibre_g: "2.8" }, { portions: [{ id: "55555555-5555-4555-8555-555555555555", label: "1 cup", unitCode: "cup", grams: "200", state: "raw", method: "reference_table", confidence: "verified" }] })],
  [DAL, food(DAL, "Toor dal, dry", { energy_kcal: "330", protein_g: "22.3", carbohydrate_g: "57.6", fat_g: "1.7", fibre_g: "15.5" }, { state: "dried" })],
  [OIL, food(OIL, "Groundnut oil", { energy_kcal: "900", protein_g: "0", carbohydrate_g: "0", fat_g: "100", fibre_g: "0" }, { densityGPerMl: "0.92" })],
  [PENDING, food(PENDING, "AI guess", { energy_kcal: "100", protein_g: "1", carbohydrate_g: "20", fat_g: "1", fibre_g: "1" }, { status: "provisional", owner: "mine" })],
]);

const getFoods = vi.fn(async (_user: string, ids: string[]) => new Map([...foods].filter(([id]) => ids.includes(id))));
vi.mock("./foods", () => ({ getFoods: (...args: [string, string[]]) => getFoods(...args) }));

const query = vi.fn();
vi.mock("../db", () => ({ query: (...args: unknown[]) => query(...args) }));

const { cleanRecipeInput, previewRecipe, createRecipe } = await import("./recipes");

const khichdi = {
  name: "Khichdi",
  preparationMethod: "boiled",
  ingredients: [
    { foodId: RICE, quantity: "100", unit: "g" },
    { foodId: DAL, quantity: "50", unit: "g" },
    { foodId: OIL, quantity: "10", unit: "ml" },
  ],
  yield: { finalCookedWeightG: "600", servingCount: "4", discardedFatG: null, yieldMethod: "measured" },
};

beforeEach(() => {
  query.mockReset();
  getFoods.mockClear();
});

describe("cleanRecipeInput", () => {
  it("rejects a recipe without a name, state or ingredients", () => {
    expect(() => cleanRecipeInput({})).toThrow(HttpError);
    expect(() => cleanRecipeInput({ name: "x", preparationMethod: "boiled", ingredients: [] })).toThrow(/at least one ingredient/);
    expect(() => cleanRecipeInput({ name: "x", preparationMethod: "mystery", ingredients: [{ foodId: RICE, quantity: "1", unit: "g" }] })).toThrow(/prepared/);
  });

  it("rejects bad quantities, units and portion references", () => {
    const base = { name: "x", preparationMethod: "boiled" };
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: RICE, quantity: "0", unit: "g" }] })).toThrow(/above zero/);
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: RICE, quantity: "abc", unit: "g" }] })).toThrow(/not a number/);
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: RICE, quantity: "1", unit: "cup" }] })).toThrow(/unit/);
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: RICE, quantity: "1", unit: "portion" }] })).toThrow(/which portion/);
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: "nin-rice", quantity: "1", unit: "g" }] })).toThrow(/from the database/);
    expect(() => cleanRecipeInput({ ...base, ingredients: [{ foodId: RICE, quantity: "1", unit: "g" }], yield: { yieldMethod: "guess" } })).toThrow(/Yield method/);
  });

  it("normalises numbers to canonical decimal strings and trims text", () => {
    const clean = cleanRecipeInput({ ...khichdi, name: "  Khichdi   deluxe ", ingredients: [{ foodId: RICE, quantity: 100.5, unit: "g", note: "  washed " }], yield: { finalCookedWeightG: "600.00", servingCount: 4 } });
    expect(clean.name).toBe("Khichdi deluxe");
    expect(clean.ingredients[0]).toEqual({ foodId: RICE, quantity: "100.5", unit: "g", portionId: null, optional: false, note: "washed" });
    expect(clean.yield).toEqual({ finalCookedWeightG: "600", servingCount: "4", discardedFatG: null, yieldMethod: null, notes: null });
  });
});

describe("previewRecipe", () => {
  it("resolves ingredients to the person's visible foods and runs the calculator exactly", async () => {
    const { nutrition, ingredients } = await previewRecipe(USER, khichdi);
    expect(getFoods).toHaveBeenCalledWith(USER, [RICE, DAL, OIL]);
    // Oil: 10 ml × 0.92 g/ml = 9.2 g. Grams in: 100 + 50 + 9.2 = 159.2; final weight measured 600.
    expect(ingredients[2].grams).toBe("9.2");
    // Energy: 356 + 165 + 82.8 = 603.8 kcal; protein 7.9 + 11.15 + 0 = 19.05.
    expect(nutrition.totals.values.energy_kcal).toBe("603.8");
    expect(nutrition.totals.values.protein_g).toBe("19.05");
    expect(nutrition.totals.values.fat_g).toBe("10.55");
    expect(nutrition.finalWeightG).toBe("600");
    expect(nutrition.yieldMethod).toBe("measured");
    // Per 100 g: 603.8 × 100 / 600 = 100.633333333
    expect(nutrition.per100g.values.energy_kcal).toBe("100.633333333");
    expect(nutrition.perServing?.values.energy_kcal).toBe("150.95");
    expect(nutrition.averageServingWeightG).toBe("150");
    expect(nutrition.snapshotId).toBeNull();
    expect(nutrition.warnings.map((w) => w.code)).toContain("fat_fully_retained");
    expect(query).not.toHaveBeenCalled();
  });

  it("refuses a provisional (unconfirmed) food and a food the person cannot see", async () => {
    await expect(previewRecipe(USER, { ...khichdi, ingredients: [{ foodId: PENDING, quantity: "10", unit: "g" }] })).rejects.toThrow(/waiting for your confirmation/);
    await expect(previewRecipe(USER, { ...khichdi, ingredients: [{ foodId: "99999999-9999-4999-8999-999999999999", quantity: "10", unit: "g" }] })).rejects.toThrow(/isn't a food you can use/);
  });

  it("turns calculator input errors into 400s", async () => {
    const noDensity = { ...khichdi, ingredients: [{ foodId: DAL, quantity: "10", unit: "ml" }] };
    await expect(previewRecipe(USER, noDensity)).rejects.toMatchObject({ status: 400 });
    const portionGone = { ...khichdi, ingredients: [{ foodId: RICE, quantity: "1", unit: "portion", portionId: "66666666-6666-4666-8666-666666666666" }] };
    await expect(previewRecipe(USER, portionGone)).rejects.toThrow(/portion isn't available/);
  });

  it("uses household portions through the food's own portion table", async () => {
    const { ingredients, nutrition } = await previewRecipe(USER, { ...khichdi, ingredients: [{ foodId: RICE, quantity: "1.5", unit: "portion", portionId: "55555555-5555-4555-8555-555555555555" }], yield: {} });
    expect(ingredients[0].grams).toBe("300");
    expect(nutrition.totals.values.energy_kcal).toBe("1068");
    expect(nutrition.yieldMethod).toBe("assumed_no_change");
    expect(nutrition.finalWeightG).toBe("300");
  });
});

describe("createRecipe", () => {
  it("writes the version row, ingredients, yield and a snapshot carrying the fact ids", async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM nutrition.recipes r")) {
        return [
          {
            id: "r1",
            family_id: "f1",
            version: 1,
            owner_user_id: USER,
            name: "Khichdi",
            description: null,
            cuisine: null,
            preparation_method: "boiled",
            status: "published",
            created_at: "2026-11-11T00:00:00Z",
            updated_at: "2026-11-11T00:00:00Z",
            ingredients: [],
            yield: { final_cooked_weight_g: "600.0000", serving_count: "4.00", average_serving_weight_g: "150.0000", discarded_fat_g: null, yield_method: "measured", yield_confidence: "verified", notes: null },
            snapshot: { id: "s1", calculation_version: "recipe-1", final_weight_g: "600.0000", yield_method: "measured", serving_count: "4.00", total_nutrients: { values: {}, incomplete: [] }, per_100g_nutrients: { values: {}, incomplete: [] }, per_serving_nutrients: null, warnings: [], calculated_at: "2026-11-11T00:00:00Z", ingredient_snapshot: [] },
          },
        ];
      }
      return [];
    });
    const recipe = await createRecipe(USER, khichdi);
    const sqls = query.mock.calls.map((c) => String(c[0]));
    expect(sqls.filter((s) => s.includes("INSERT INTO nutrition.recipes "))).toHaveLength(1);
    expect(sqls.filter((s) => s.includes("INSERT INTO nutrition.recipe_ingredients"))).toHaveLength(1);
    expect(sqls.filter((s) => s.includes("INSERT INTO nutrition.recipe_yields"))).toHaveLength(1);
    const snap = query.mock.calls.find((c) => String(c[0]).includes("recipe_nutrition_snapshots"))!;
    const params = snap[1] as unknown[];
    expect(params[1]).toBe(1);
    expect(params[2]).toBe("recipe-1");
    const ingredientSnapshot = JSON.parse(params[3] as string) as { foodId: string; factIds: Record<string, string>; grams: string }[];
    expect(ingredientSnapshot).toHaveLength(3);
    expect(ingredientSnapshot[0].factIds.energy_kcal).toBe("fact-11-energy_kcal");
    expect(ingredientSnapshot[2].grams).toBe("9.2");
    expect(params[4]).toBe("600");
    const yieldParams = query.mock.calls.find((c) => String(c[0]).includes("recipe_yields"))![1] as unknown[];
    expect(yieldParams.slice(1, 7)).toEqual(["600", "4", "150", null, "measured", "verified"]);
    expect(recipe.id).toBe("r1");
    expect(recipe.owner).toBe("mine");
    expect(recipe.yield.finalCookedWeightG).toBe("600");
    expect(recipe.nutrition.servingCount).toBe("4");
  });
});
