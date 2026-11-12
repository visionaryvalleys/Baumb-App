import { describe, expect, it } from "vitest";
import { Decimal } from "@/calculations/decimal";
import ifctRaw from "@/data/ifct2017-raw.json";
import seed from "@/data/indian-foods.json";
import type { Food } from "@/lib/types";
import { FOOD_STATES, NUTRIENT_ROWS, SOURCES, seedRows, stateFor, unitCodeFor } from "./seed-rows";

const foods = seed as Food[];
const raw = ifctRaw;
const rows = seedRows();

describe("seed rows", () => {
  it("covers every reference food with five facts and an alias; portions only where the source gives one", () => {
    expect(foods.length).toBe(920);
    expect(raw.length).toBe(539);
    expect(rows.foods.length).toBe(920 + 539);
    // The 14 oils and fats have no printed energy, so they contribute four facts rather than five.
    expect(rows.facts.length).toBe((920 + 539) * 5 - 14);
    expect(new Set(rows.foods.map((f) => f.legacy_id)).size).toBe(920 + 539);
    const withPortion = new Set(rows.portions.map((p) => p.legacy_id));
    const withAlias = new Set(rows.aliases.map((a) => a.legacy_id));
    // 106 INDB recipes carry no household portion. The IFCT composition rows have none either; no cup size is invented.
    expect(withPortion.size).toBe(814);
    expect(withAlias.size).toBe(920 + 539);
    expect(rows.foods.filter((f) => f.legacy_id === "ifct-l002")).toHaveLength(1);
  });

  it("writes values as exact decimal text taken from the dataset", () => {
    const rice = rows.facts.filter((f) => f.legacy_id === "nin-rice");
    expect(rice.map((f) => [f.nutrient_code, f.value_per_100])).toEqual([
      ["energy_kcal", "113.3"],
      ["protein_g", "2.6"],
      ["carbohydrate_g", "25.4"],
      ["fat_g", "0.2"],
      ["fibre_g", "1.2"],
    ]);
    const milled = rows.facts.filter((f) => f.legacy_id === "ifct-a015");
    expect(milled.map((f) => [f.nutrient_code, f.value_per_100])).toEqual([
      ["energy_kcal", "356.4"],
      ["protein_g", "7.94"],
      ["carbohydrate_g", "78.24"],
      ["fat_g", "0.52"],
      ["fibre_g", "2.81"],
    ]);
    expect(rows.facts.filter((f) => f.legacy_id === "ifct-t001").map((f) => f.nutrient_code)).toEqual(["protein_g", "carbohydrate_g", "fat_g", "fibre_g"]);
    for (const fact of rows.facts) expect(Decimal.parse(fact.value_per_100)).not.toBeNull();
    for (const portion of rows.portions) expect(Decimal.from(portion.grams).compare(0)).toBe(1);
  });

  it("records where each number came from and how much to trust it", () => {
    const byId = (id: string) => rows.facts.find((f) => f.legacy_id === id)!;
    expect(byId("indb-asc313")).toMatchObject({ source_id: "indb-ifct2017", source_ref: "INDB ASC313", method: "calculated_from_recipe", quality_status: "verified" });
    expect(byId("ifct-l002")).toMatchObject({ source_id: "ifct2017", source_ref: "IFCT 2017 L002", method: "analysed", quality_status: "verified" });
    expect(byId("ifct-a015")).toMatchObject({ source_id: "ifct2017", source_ref: "IFCT 2017 A015", method: "analysed", quality_status: "verified" });
    expect(rows.foods.find((f) => f.legacy_id === "ifct-a015")).toMatchObject({ state: "raw", canonical_name: "Rice, raw, milled" });
    expect(rows.foods.find((f) => f.legacy_id === "ifct-t001")).toMatchObject({ state: "raw", source_ref: "IFCT 2017 T001" });
    expect(byId("nin-rice")).toMatchObject({ source_id: "nin-dgi2011", method: "derived_from_energy", quality_status: "provisional" });
    expect(byId("nin-squash")).toMatchObject({ source_id: "nin-dgi2011", method: "derived_from_energy", quality_status: "provisional" });
    const sourceIds = new Set(SOURCES.map((s) => s.id));
    for (const f of rows.foods) expect(sourceIds.has(f.source_id)).toBe(true);
    for (const f of rows.facts) expect(f.carbohydrate_basis).toBe(f.nutrient_code === "carbohydrate_g" ? "available" : null);
  });

  it("assigns a food state from the name, never leaving it blank", () => {
    expect(stateFor({ id: "nin-rice", name: "Rice, boiled", category: "Rice dishes" })).toBe("boiled");
    expect(stateFor({ id: "nin-fried-egg", name: "Egg, fried", category: "Meat, fish & eggs" })).toBe("fried");
    expect(stateFor({ id: "ifct-l002", name: "Milk, cow (whole)", category: "Beverages" })).toBe("raw");
    expect(stateFor({ id: "nin-tea", name: "Tea with milk and sugar", category: "Beverages" })).toBe("as_served");
    expect(stateFor({ id: "indb-asc313", name: "Pineapple souffle", category: "Sweets & desserts" })).toBe("cooked");
    expect(stateFor({ id: "nin-veg-dry", name: "Vegetable, dry (sabzi / poriyal)", category: "Curries & vegetables" })).toBe("cooked");
    for (const f of rows.foods) expect(FOOD_STATES).toContain(f.state);
  });

  it("keeps alias keys unique per food, short enough for the column and identical to the browser rule", () => {
    const seen = new Set<string>();
    for (const a of rows.aliases) {
      const key = `${a.legacy_id}|${a.alias_key}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(a.alias_key.length).toBeLessThanOrEqual(80);
      expect(a.alias_key).toBe(a.alias_key.toLowerCase());
    }
    const rice = rows.aliases.filter((a) => a.legacy_id === "nin-rice");
    expect(rice[0]).toMatchObject({ alias: "Rice, boiled", alias_key: "rice boiled", language: "en", alias_type: "canonical" });
    expect(rice.map((a) => a.alias_key)).toContain("chawal");
  });

  it("parses household unit codes and keeps portion labels unique per food", () => {
    expect(unitCodeFor("1 cup")).toBe("cup");
    expect(unitCodeFor("1 katori (½ cup)")).toBe("katori");
    expect(unitCodeFor("¾ cup")).toBe("cup");
    expect(unitCodeFor("1 glass (200 ml)")).toBe("glass");
    expect(unitCodeFor("whole pizza (6 slices)")).toBe("whole");
    const seen = new Set<string>();
    for (const p of rows.portions) {
      const key = `${p.legacy_id}|${p.label.toLowerCase()}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(p.label.length).toBeLessThanOrEqual(60);
    }
  });

  it("declares the nine nutrients with the five core ones required", () => {
    expect(NUTRIENT_ROWS.map((n) => n.code)).toEqual(["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sodium_mg", "saturated_fat_g", "sugars_g", "alcohol_g"]);
    expect(NUTRIENT_ROWS.filter((n) => n.required).length).toBe(5);
  });
});
