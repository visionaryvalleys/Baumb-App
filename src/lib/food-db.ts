import type { DecimalString } from "@/calculations/decimal";
import type { NutrientCode, NutrientValues, ReferenceBasis } from "@/calculations/nutrition-math";

/**
 * The food database as the app sees it: identity, state, provenance and exact per-100 values.
 * Shared by the server (which builds these from the nutrition tables) and the screens (which never see the tables).
 */

export type FoodState = "raw" | "cooked" | "boiled" | "steamed" | "fried" | "roasted" | "baked" | "dried" | "soaked" | "as_served" | "as_packaged" | "unknown";
export const FOOD_STATES: readonly FoodState[] = ["raw", "cooked", "boiled", "steamed", "fried", "roasted", "baked", "dried", "soaked", "as_served", "as_packaged", "unknown"];

export const FOOD_STATE_LABELS: Readonly<Record<FoodState, string>> = {
  raw: "raw",
  cooked: "cooked",
  boiled: "boiled",
  steamed: "steamed",
  fried: "fried",
  roasted: "roasted",
  baked: "baked",
  dried: "dried",
  soaked: "soaked",
  as_served: "as served",
  as_packaged: "as packaged",
  unknown: "state not known",
};

export type FactMethod = "analysed" | "calculated_from_recipe" | "derived_from_energy" | "label" | "ai_estimate" | "user_entered";
export type Quality = "verified" | "provisional" | "disputed";
export type FoodStatus = "active" | "provisional" | "retired";

export interface FoodFact {
  /** The fact row id; recipes and meal logs keep it so a value can be traced even after it is superseded. */
  id: string;
  code: NutrientCode;
  valuePer100: DecimalString;
  basis: ReferenceBasis;
  method: FactMethod;
  quality: Quality;
  carbohydrateBasis: "available" | "total" | "by_difference" | null;
}

export interface FoodPortion {
  id: string;
  label: string;
  unitCode: string | null;
  grams: DecimalString;
  state: FoodState;
  method: "weighed" | "reference_table" | "estimated" | "user_entered" | "ai_estimate";
  confidence: Quality;
}

export interface FoodRecord {
  id: string;
  /** The id the app used before the database (nin-rice). Null for new foods. */
  legacyId: string | null;
  name: string;
  group: string | null;
  state: FoodState;
  basis: ReferenceBasis;
  densityGPerMl: DecimalString | null;
  /** "mine" is a food this person added; "shared" is a reference food everyone sees. */
  owner: "mine" | "shared";
  status: FoodStatus;
  source: { id: string; name: string; ref: string | null };
  /** The weakest quality among the required nutrients, so a food with one provisional number says so. */
  quality: Quality;
  facts: FoodFact[];
  per100: NutrientValues;
  portions: FoodPortion[];
  aliases: string[];
  notes: string | null;
  updatedAt: string;
}

/** What a person sends to add or edit one of their own foods. Values are decimal strings; blank means not known. */
export interface FoodInput {
  name: string;
  group?: string | null;
  state: FoodState;
  basis?: ReferenceBasis;
  densityGPerMl?: DecimalString | null;
  per100: NutrientValues;
  portions: { label: string; grams: DecimalString }[];
  aliases?: string[];
  notes?: string | null;
}

export const MAX_FOOD_PORTIONS = 8;
export const MAX_FOOD_ALIASES = 12;
