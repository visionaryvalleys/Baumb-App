import { FoodApiError } from "./food-api";
import type { RecipeIngredientRecord, RecipeInput, RecipeNutrition, RecipeRecord } from "./recipe-db";

/** Browser-side calls to the recipe engine. Same cookie session and error shape as the food calls. */

async function call<T>(input: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, { credentials: "same-origin", ...init });
  } catch {
    throw new FoodApiError("Can't reach Ostin. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!res.ok) throw new FoodApiError(body.error ?? "Something went wrong.", res.status, body.code);
  return body;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function calculateRecipe(input: RecipeInput, signal?: AbortSignal) {
  return call<{ nutrition: RecipeNutrition; ingredients: RecipeIngredientRecord[] }>("/api/v1/recipes/calculate", { ...json("POST", input), signal });
}

export function listMyRecipes() {
  return call<{ recipes: RecipeRecord[] }>("/api/v1/recipes");
}

export function getRecipe(id: string) {
  return call<{ recipe: RecipeRecord }>(`/api/v1/recipes/${encodeURIComponent(id)}`);
}

export function createRecipe(input: RecipeInput) {
  return call<{ recipe: RecipeRecord }>("/api/v1/recipes", json("POST", input));
}

export function updateRecipe(id: string, input: RecipeInput) {
  return call<{ recipe: RecipeRecord }>(`/api/v1/recipes/${encodeURIComponent(id)}`, json("PATCH", input));
}

export function archiveRecipe(id: string) {
  return call<void>(`/api/v1/recipes/${encodeURIComponent(id)}`, { method: "DELETE" });
}
