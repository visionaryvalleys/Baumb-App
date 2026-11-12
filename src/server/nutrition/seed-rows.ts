import { foodKey } from "@/calculations/food-key";
import { NUTRIENTS, type NutrientCode } from "@/calculations/nutrition-math";
import ifctRaw from "@/data/ifct2017-raw.json";
import seed from "@/data/indian-foods.json";
import { FOOD_STATES, type FactMethod, type FoodState, type Quality } from "@/lib/food-db";
import type { Food } from "@/lib/types";

/**
 * Turns the reference foods into rows for the nutrition tables, with the provenance each row deserves.
 * Prepared dishes live in src/data/indian-foods.json. src/data/ifct2017-raw.json is the IFCT 2017 composition
 * table minus L001–L003, which that file already records. Pure: no database, no randomness.
 */

type Per100 = { calories: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null; fiberG: number | null };

/** Energy is null only where IFCT 2017 prints no figure: the 14 oils and fats. */
type SeedFood = Omit<Food, "per100g"> & { per100g: Per100 };

const referenceFoods: readonly SeedFood[] = [...(seed as SeedFood[]), ...(ifctRaw as SeedFood[])];

export { FOOD_STATES };

export interface SourceRow {
  id: string;
  name: string;
  publisher: string | null;
  edition: string | null;
  url: string | null;
  licence: string | null;
  kind: "reference_table" | "derived" | "user_entry" | "ai_estimate" | "product_label" | "recipe";
}

export const SOURCES: readonly SourceRow[] = [
  {
    id: "ifct2017",
    name: "Indian Food Composition Tables 2017",
    publisher: "ICMR-National Institute of Nutrition, Hyderabad",
    edition: "2017 (Longvah, Ananthan, Bhaskarachary, Venkaiah)",
    url: "https://www.nin.res.in/",
    licence: "Reference values reused under ICMR-NIN terms, accepted by the app owner",
    kind: "reference_table",
  },
  {
    id: "indb-ifct2017",
    name: "Indian Nutrient Databank recipe values calculated from IFCT 2017",
    publisher: "ICMR-National Institute of Nutrition, Hyderabad",
    edition: "INDB recipe codes ASC/BFP/OSR",
    url: "https://www.nin.res.in/",
    licence: "Reference values reused under ICMR-NIN terms, accepted by the app owner",
    kind: "reference_table",
  },
  {
    id: "nin-dgi2011",
    name: "Dietary Guidelines for Indians 2011, Annexure 8 energy per serving, with INDB macronutrient ratios",
    publisher: "ICMR-National Institute of Nutrition, Hyderabad",
    edition: "2011",
    url: "https://www.nin.res.in/",
    licence: "Reference values reused under ICMR-NIN terms, accepted by the app owner",
    kind: "derived",
  },
  { id: "user", name: "Entered by the person who owns the food", publisher: null, edition: null, url: null, licence: null, kind: "user_entry" },
  { id: "ai", name: "AI estimate proposed by the model and confirmed by the person", publisher: null, edition: null, url: null, licence: null, kind: "ai_estimate" },
  { id: "label", name: "Product nutrition label", publisher: null, edition: null, url: null, licence: null, kind: "product_label" },
  { id: "recipe", name: "Calculated from the recipe's ingredients", publisher: null, edition: null, url: null, licence: null, kind: "recipe" },
];

export interface NutrientRow {
  code: NutrientCode;
  name: string;
  unit: string;
  display_places: number;
  required: boolean;
  sort_order: number;
}

export const NUTRIENT_ROWS: readonly NutrientRow[] = NUTRIENTS.map((n, i) => ({ code: n.code, name: n.name, unit: n.unit, display_places: n.displayPlaces, required: n.required, sort_order: i }));

export interface FoodRow {
  legacy_id: string;
  canonical_name: string;
  food_group: string;
  state: FoodState;
  source_id: string;
  source_ref: string;
}

export interface AliasRow {
  legacy_id: string;
  alias: string;
  alias_key: string;
  language: string;
  alias_type: "canonical" | "common" | "regional" | "spelling" | "brand";
}

export interface FactRow {
  legacy_id: string;
  nutrient_code: NutrientCode;
  value_per_100: string;
  original_unit: string;
  carbohydrate_basis: "available" | null;
  method: FactMethod;
  quality_status: Quality;
  source_id: string;
  source_ref: string;
}

export interface PortionRow {
  legacy_id: string;
  label: string;
  unit_code: string | null;
  grams: string;
  preparation_state: FoodState;
  measurement_method: "weighed" | "reference_table" | "estimated" | "user_entered" | "ai_estimate";
  confidence_status: Quality;
  sort_order: number;
  source_id: string;
}

export interface SeedRows {
  foods: FoodRow[];
  aliases: AliasRow[];
  facts: FactRow[];
  portions: PortionRow[];
}

const STATE_WORDS: readonly [RegExp, FoodState][] = [
  [/\braw\b/i, "raw"],
  [/\bboiled\b/i, "boiled"],
  [/\bsteamed\b/i, "steamed"],
  [/\bfried\b|\bfry\b/i, "fried"],
  [/\broasted\b|\broast\b/i, "roasted"],
  [/\bbaked\b/i, "baked"],
  [/\bdried\b/i, "dried"],
  [/\bsoaked\b/i, "soaked"],
];

/** The state the figures describe. Reference recipes are cooked dishes; drinks are as served; IFCT composition rows are raw unless the name says otherwise. */
export function stateFor(food: Pick<Food, "id" | "name" | "category">): FoodState {
  for (const [pattern, state] of STATE_WORDS) if (pattern.test(food.name)) return state;
  if (food.id.startsWith("ifct-")) return "raw";
  if (food.category === "Beverages") return "as_served";
  return "cooked";
}

/** "1 katori (½ cup)" → "katori"; "¾ cup" → "cup"; "whole pizza (6 slices)" → "whole". */
export function unitCodeFor(label: string): string | null {
  const word = label
    .replace(/\(.*?\)/g, " ")
    .replace(/^[\d½¼¾⅓⅔.\s/]+/, "")
    .trim()
    .split(/\s+/)[0];
  return word ? word.toLowerCase().replace(/[^a-z]/g, "") || null : null;
}

interface Provenance {
  source_id: string;
  source_ref: string;
  method: FactMethod;
  quality: Quality;
}

function provenanceFor(food: Pick<SeedFood, "id" | "source">): Provenance {
  const source = food.source ?? "";
  if (food.id.startsWith("indb-")) {
    const code = /INDB (\w+)/.exec(source)?.[1] ?? food.id.slice(5).toUpperCase();
    return { source_id: "indb-ifct2017", source_ref: `INDB ${code}`, method: "calculated_from_recipe", quality: "verified" };
  }
  if (food.id.startsWith("ifct-")) {
    const code = /IFCT 2017 (\w+)/.exec(source)?.[1] ?? food.id.slice(5).toUpperCase();
    return { source_id: "ifct2017", source_ref: `IFCT 2017 ${code}`, method: "analysed", quality: "verified" };
  }
  // NIN DGI 2011 energy per serving spread over INDB macro ratios (or assumed sugar-only): derived, so provisional.
  return { source_id: "nin-dgi2011", source_ref: source || "ICMR-NIN DGI 2011 Annexure 8", method: "derived_from_energy", quality: "provisional" };
}

const FACTS: readonly [NutrientCode, keyof Per100, string][] = [
  ["energy_kcal", "calories", "kcal"],
  ["protein_g", "proteinG", "g"],
  ["carbohydrate_g", "carbsG", "g"],
  ["fat_g", "fatG", "g"],
  ["fibre_g", "fiberG", "g"],
];

export function seedRows(foods: readonly SeedFood[] = referenceFoods): SeedRows {
  const rows: SeedRows = { foods: [], aliases: [], facts: [], portions: [] };
  for (const food of foods) {
    const state = stateFor(food);
    const prov = provenanceFor(food);
    rows.foods.push({ legacy_id: food.id, canonical_name: food.name, food_group: food.category, state, source_id: prov.source_id, source_ref: prov.source_ref });

    const seen = new Set<string>();
    const nameKey = foodKey(food.name);
    if (nameKey) {
      seen.add(nameKey);
      rows.aliases.push({ legacy_id: food.id, alias: food.name, alias_key: nameKey, language: "en", alias_type: "canonical" });
    }
    for (const alias of food.aliases ?? []) {
      const key = foodKey(alias);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      // Romanised regional names (chawal, annam, sadam) sit next to English spellings; the dataset doesn't say which is which.
      rows.aliases.push({ legacy_id: food.id, alias, alias_key: key, language: "und", alias_type: "common" });
    }

    for (const [code, field, unit] of FACTS) {
      const value = food.per100g[field];
      if (value == null) continue;
      rows.facts.push({
        legacy_id: food.id,
        nutrient_code: code,
        value_per_100: String(value),
        original_unit: unit,
        carbohydrate_basis: code === "carbohydrate_g" ? "available" : null,
        method: prov.method,
        quality_status: prov.quality,
        source_id: prov.source_id,
        source_ref: prov.source_ref,
      });
    }

    const labels = new Set<string>();
    food.servings.forEach((serving, index) => {
      const label = serving.label.trim();
      if (!label || labels.has(label.toLowerCase()) || !(serving.grams > 0)) return;
      labels.add(label.toLowerCase());
      rows.portions.push({
        legacy_id: food.id,
        label,
        unit_code: unitCodeFor(label),
        grams: String(serving.grams),
        preparation_state: state,
        measurement_method: "reference_table",
        confidence_status: prov.quality,
        sort_order: index,
        source_id: prov.source_id,
      });
    });
  }
  return rows;
}
