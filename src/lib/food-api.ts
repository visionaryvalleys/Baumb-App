import type { FoodInput, FoodRecord } from "./food-db";
import type { Food } from "./types";

/** Browser-side calls to the food database. Every call is for the signed-in person; the server scopes the data. */

export class FoodApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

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

export function searchFoods(q: string, signal?: AbortSignal) {
  return call<{ key: string; foods: FoodRecord[] }>(`/api/v1/foods/search?q=${encodeURIComponent(q)}`, { signal });
}

export function getFood(id: string) {
  return call<{ food: FoodRecord }>(`/api/v1/foods/${encodeURIComponent(id)}`);
}

export function listMyFoods() {
  return call<{ foods: FoodRecord[] }>("/api/v1/foods");
}

export function createFood(input: FoodInput) {
  return call<{ food: FoodRecord }>("/api/v1/foods", json("POST", input));
}

export function updateFood(id: string, input: FoodInput) {
  return call<{ food: FoodRecord }>(`/api/v1/foods/${encodeURIComponent(id)}`, json("PATCH", input));
}

export function confirmFood(id: string) {
  return call<{ food: FoodRecord }>(`/api/v1/foods/${encodeURIComponent(id)}`, json("PATCH", { confirm: true }));
}

export function retireFood(id: string) {
  return call<void>(`/api/v1/foods/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export interface PhraseResult {
  key: string;
  status: "matched" | "estimated" | "not_food" | "unavailable";
  food: Food | null;
  record: FoodRecord | null;
}

/** Database first, then AI (if allowed). An AI answer comes back as a provisional food to confirm. */
export function resolvePhrase(name: string) {
  return call<{ ai: boolean; results: PhraseResult[] }>("/api/foods/resolve", json("POST", { names: [name] }));
}
