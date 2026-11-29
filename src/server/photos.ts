import "server-only";
import type { AppState } from "@/lib/types";

/** Progress photos are not part of the product. Drop any that arrive in account JSON. */
export function stripPhotos(state: AppState): AppState {
  if (!state.photos?.length) return state;
  return { ...state, photos: [] };
}
