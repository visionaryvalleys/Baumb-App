import "server-only";
import type { Food, FoodServing } from "@/lib/types";

export interface FoodRow {
  Id: string;
  Name: string;
  Aliases: string;
  Category: string;
  Calories: number;
  ProteinG: number;
  CarbsG: number;
  FatG: number;
  FiberG: number;
  ServingsJson: string;
  Source: string;
  Priority: number;
}

export const FOOD_COLUMNS = `id AS "Id", name AS "Name", aliases AS "Aliases", category AS "Category", calories AS "Calories", protein_g AS "ProteinG", carbs_g AS "CarbsG", fat_g AS "FatG", fiber_g AS "FiberG", servings_json AS "ServingsJson", source AS "Source", priority AS "Priority"`;
export const FOOD_JOIN_COLUMNS = `f.id AS "Id", f.name AS "Name", f.aliases AS "Aliases", f.category AS "Category", f.calories AS "Calories", f.protein_g AS "ProteinG", f.carbs_g AS "CarbsG", f.fat_g AS "FatG", f.fiber_g AS "FiberG", f.servings_json AS "ServingsJson", f.source AS "Source", f.priority AS "Priority"`;

/** Foods the AI added (ids start with this) are fetched one by one when typed, not shipped in the catalogue. */
export const AI_FOOD_PREFIX = "ai-";

export function toFood(r: FoodRow): Food {
  let servings: FoodServing[] = [];
  try {
    servings = JSON.parse(r.ServingsJson) as FoodServing[];
  } catch {}
  return {
    id: r.Id,
    name: r.Name,
    aliases: r.Aliases ? r.Aliases.split("|") : [],
    category: r.Category,
    per100g: { calories: Number(r.Calories), proteinG: Number(r.ProteinG), carbsG: Number(r.CarbsG), fatG: Number(r.FatG), fiberG: Number(r.FiberG) },
    servings,
    source: r.Source,
    priority: r.Priority,
  };
}

/** Nutrition is estimated per dish. The shared food table is not served or refilled. */
export function getFoodCatalogue(): Promise<Food[]> {
  return Promise.resolve([]);
}
