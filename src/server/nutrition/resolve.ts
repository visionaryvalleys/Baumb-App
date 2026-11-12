import "server-only";
import { foodKey, isLookupKey } from "@/calculations/food-key";
import type { FoodRecord } from "@/lib/food-db";
import type { Food } from "@/lib/types";
import { aiEnabled } from "../ai";
import { type ResolveStatus, resolveFoods } from "../food-ai";
import { findFoodsByKey, saveAiProposal, toLegacyFood } from "./foods";

/**
 * Database first, AI only for what the database does not have.
 *   1. The phrase is matched against every alias of the reference foods and this person's own foods.
 *   2. Phrases nothing matches go to the model (only if the person allowed AI).
 *   3. Each model answer is saved as a provisional food for this person, who confirms it before it becomes theirs.
 */

export interface PhraseResolution {
  key: string;
  status: ResolveStatus;
  food: Food | null;
  record: FoodRecord | null;
}

export async function resolvePhrases(user: { id: string; aiConsent: boolean }, names: string[]): Promise<PhraseResolution[]> {
  const keys = [...new Set(names.map(foodKey).filter(isLookupKey))];
  const stored = await findFoodsByKey(user.id, keys);
  const out = new Map<string, PhraseResolution>();
  for (const key of keys) {
    const record = stored.get(key);
    if (record) out.set(key, { key, status: "matched", food: toLegacyFood(record), record });
  }

  const misses = keys.filter((key) => !out.has(key));
  if (misses.length && user.aiConsent && aiEnabled()) {
    const answers = await resolveFoods(misses, true);
    for (const answer of answers) {
      if (answer.status === "estimated" && answer.food) {
        try {
          const record = await saveAiProposal(user.id, answer.key, answer.food);
          out.set(answer.key, { key: answer.key, status: record.status === "active" ? "matched" : "estimated", food: toLegacyFood(record), record });
          continue;
        } catch (err) {
          console.warn(`[nutrition] could not keep the estimate for "${answer.key}":`, err instanceof Error ? err.message : err);
        }
      }
      out.set(answer.key, { key: answer.key, status: answer.status, food: answer.food, record: null });
    }
  }

  return keys.map((key) => out.get(key) ?? { key, status: "unavailable", food: null, record: null });
}
