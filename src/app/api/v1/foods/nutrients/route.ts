import { NUTRIENTS } from "@/calculations/nutrition-math";
import { FOOD_STATES } from "@/lib/food-db";

/** GET /api/v1/foods/nutrients — the nutrient dictionary and the food states the database accepts. Public, static. */
export function GET() {
  return Response.json({ nutrients: NUTRIENTS, states: FOOD_STATES }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
