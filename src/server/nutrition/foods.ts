import "server-only";
import { Decimal } from "@/calculations/decimal";
import { foodKey, isLookupKey } from "@/calculations/food-key";
import { CORE_NUTRIENTS, NUTRIENT_CODES, type NutrientCode, type NutrientValues, type ReferenceBasis, checkEnergyConsistency, checkPhysicalBounds, isNutrientCode } from "@/calculations/nutrition-math";
import { FOOD_STATES, type FactMethod, type FoodFact, type FoodInput, type FoodPortion, type FoodRecord, type FoodState, MAX_FOOD_ALIASES, MAX_FOOD_PORTIONS, type Quality } from "@/lib/food-db";
import type { Food } from "@/lib/types";
import { query } from "../db";
import { HttpError } from "../http";
import { ensureReferenceFoods } from "./seed";

/**
 * Engine One: the food database. Every read is scoped to the signed-in person: shared reference foods plus the
 * foods they added themselves. Nothing another person added is ever visible. Numbers leave here as decimal strings.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUERY = 80;
export const SEARCH_LIMIT = 25;

interface FoodRow {
  id: string;
  legacy_id: string | null;
  canonical_name: string;
  food_group: string | null;
  state: FoodState;
  density_g_per_ml: string | null;
  owner_user_id: string | null;
  status: "active" | "provisional" | "retired";
  source_id: string;
  source_name: string;
  source_ref: string | null;
  notes: string | null;
  updated_at: string;
  facts: { id: string; code: NutrientCode; value: string; basis: ReferenceBasis; method: FactMethod; quality: Quality; carb: FoodFact["carbohydrateBasis"] }[] | null;
  portions: { id: string; label: string; unit: string | null; grams: string; state: FoodState; method: FoodPortion["method"]; confidence: Quality }[] | null;
  aliases: string[] | null;
}

/** One SELECT that returns a food with its live facts, live portions and aliases as JSON. */
const FOOD_SELECT = `
  SELECT f.id, f.legacy_id, f.canonical_name, f.food_group, f.state, f.density_g_per_ml::text, f.owner_user_id, f.status,
         f.source_id, s.name AS source_name, f.source_ref, f.notes, f.updated_at,
         (SELECT json_agg(json_build_object('id', x.id, 'code', x.nutrient_code, 'value', x.value_per_100::text, 'basis', x.reference_basis, 'method', x.method, 'quality', x.quality_status, 'carb', x.carbohydrate_basis) ORDER BY n.sort_order)
            FROM nutrition.food_nutrient_facts x JOIN nutrition.nutrients n ON n.code = x.nutrient_code
           WHERE x.food_id = f.id AND x.valid_to IS NULL) AS facts,
         (SELECT json_agg(json_build_object('id', p.id, 'label', p.label, 'unit', p.unit_code, 'grams', p.grams::text, 'state', p.preparation_state, 'method', p.measurement_method, 'confidence', p.confidence_status) ORDER BY p.sort_order, p.created_at)
            FROM nutrition.food_portions p WHERE p.food_id = f.id AND p.retired_at IS NULL) AS portions,
         (SELECT json_agg(a.alias ORDER BY (a.alias_type = 'canonical') DESC, a.alias) FROM nutrition.food_aliases a WHERE a.food_id = f.id) AS aliases
    FROM nutrition.foods f
    JOIN nutrition.food_sources s ON s.id = f.source_id`;

/** Reference foods must be active; a person's own foods may also be provisional (waiting for their confirmation). */
const VISIBLE = `((f.owner_user_id IS NULL AND f.status = 'active') OR (f.owner_user_id = $1 AND f.status IN ('active', 'provisional')))`;

const QUALITY_RANK: Record<Quality, number> = { verified: 0, provisional: 1, disputed: 2 };

function toRecord(row: FoodRow): FoodRecord {
  const facts: FoodFact[] = (row.facts ?? []).map((x) => ({ id: x.id, code: x.code, valuePer100: Decimal.from(x.value).toString(), basis: x.basis, method: x.method, quality: x.quality, carbohydrateBasis: x.carb }));
  const per100: NutrientValues = {};
  for (const fact of facts) per100[fact.code] = fact.valuePer100;
  const required = facts.filter((x) => (CORE_NUTRIENTS as readonly string[]).includes(x.code));
  const quality = required.length === 0 ? "disputed" : required.reduce<Quality>((worst, x) => (QUALITY_RANK[x.quality] > QUALITY_RANK[worst] ? x.quality : worst), "verified");
  return {
    id: row.id,
    legacyId: row.legacy_id,
    name: row.canonical_name,
    group: row.food_group,
    state: row.state,
    basis: facts[0]?.basis ?? "per_100_g",
    densityGPerMl: row.density_g_per_ml ? Decimal.from(row.density_g_per_ml).toString() : null,
    owner: row.owner_user_id ? "mine" : "shared",
    status: row.status,
    source: { id: row.source_id, name: row.source_name, ref: row.source_ref },
    quality,
    facts,
    per100,
    portions: (row.portions ?? []).map((p) => ({ id: p.id, label: p.label, unitCode: p.unit, grams: Decimal.from(p.grams).toString(), state: p.state, method: p.method, confidence: p.confidence })),
    aliases: row.aliases ?? [],
    notes: row.notes,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/* ───────────── Reads ───────────── */

export interface FoodSearchResult {
  key: string;
  foods: FoodRecord[];
}

/**
 * Exact alias first, then names that start with the words, then names containing them, then trigram similarity for
 * spelling slips. The person's own foods win ties. Reference foods always use the same rule for everyone.
 */
export async function searchFoods(userId: string, text: string, limit = SEARCH_LIMIT): Promise<FoodSearchResult> {
  await ensureReferenceFoods();
  const key = foodKey(text).slice(0, MAX_QUERY);
  if (!key || !isLookupKey(key)) return { key, foods: [] };
  const rows = await query<FoodRow & { score: number }>(
    `WITH hits AS (
       SELECT a.food_id,
              max(CASE WHEN a.alias_key = $2 THEN 4
                       WHEN a.alias_key LIKE $2 || ' %' OR a.alias_key LIKE $2 || '%' THEN 3
                       WHEN a.alias_key LIKE '% ' || $2 || '%' THEN 2.5
                       WHEN a.alias_key LIKE '%' || $2 || '%' THEN 2
                       ELSE similarity(a.alias_key, $2)::numeric END) AS score
         FROM nutrition.food_aliases a
         JOIN nutrition.foods f ON f.id = a.food_id
        WHERE ${VISIBLE}
          AND (a.alias_key LIKE '%' || $2 || '%' OR a.alias_key % $2)
        GROUP BY a.food_id
     )
     ${FOOD_SELECT}
     JOIN hits h ON h.food_id = f.id
     ORDER BY h.score DESC, (f.owner_user_id IS NOT NULL) DESC, length(f.canonical_name), f.canonical_name
     LIMIT $3`,
    [userId, key, Math.max(1, Math.min(limit, SEARCH_LIMIT))],
  );
  return { key, foods: rows.map(toRecord) };
}

/** Finds the foods whose alias is exactly this phrase (after normalisation). Own foods first. */
export async function findFoodsByKey(userId: string, keys: string[]): Promise<Map<string, FoodRecord>> {
  await ensureReferenceFoods();
  const wanted = [...new Set(keys.filter((k) => k && isLookupKey(k)))];
  if (!wanted.length) return new Map();
  const rows = await query<FoodRow & { alias_key: string }>(
    `${FOOD_SELECT.replace("SELECT f.id,", "SELECT k.alias_key, f.id,")}
     JOIN (SELECT DISTINCT a.food_id, a.alias_key FROM nutrition.food_aliases a WHERE a.alias_key = ANY($2::text[])) k ON k.food_id = f.id
     WHERE ${VISIBLE}
     ORDER BY (f.owner_user_id IS NOT NULL) DESC, (f.status = 'active') DESC, f.updated_at DESC`,
    [userId, wanted],
  );
  const out = new Map<string, FoodRecord>();
  for (const row of rows) if (!out.has(row.alias_key)) out.set(row.alias_key, toRecord(row));
  return out;
}

/** By database id or by the legacy id old meal logs carry. Null when it does not exist or is not visible to this person. */
export async function getFood(userId: string, id: string): Promise<FoodRecord | null> {
  await ensureReferenceFoods();
  const byUuid = UUID.test(id);
  const rows = await query<FoodRow>(`${FOOD_SELECT} WHERE ${byUuid ? "f.id = $2::uuid" : "f.legacy_id = $2"} AND (${VISIBLE} OR (f.owner_user_id = $1 AND f.status = 'retired'))`, [userId, id]);
  return rows[0] ? toRecord(rows[0]) : null;
}

/** Several foods by database id, including the person's own retired ones (old recipes may still reference them). */
export async function getFoods(userId: string, ids: string[]): Promise<Map<string, FoodRecord>> {
  await ensureReferenceFoods();
  const wanted = [...new Set(ids.filter((id) => UUID.test(id)))];
  if (!wanted.length) return new Map();
  const rows = await query<FoodRow>(`${FOOD_SELECT} WHERE f.id = ANY($2::uuid[]) AND (${VISIBLE} OR (f.owner_user_id = $1 AND f.status = 'retired'))`, [userId, wanted]);
  return new Map(rows.map((row) => [row.id, toRecord(row)]));
}

export async function listMyFoods(userId: string): Promise<FoodRecord[]> {
  await ensureReferenceFoods();
  const rows = await query<FoodRow>(`${FOOD_SELECT} WHERE f.owner_user_id = $1 AND f.status IN ('active', 'provisional') ORDER BY (f.status = 'provisional') DESC, f.updated_at DESC LIMIT 200`, [userId]);
  return rows.map(toRecord);
}

/* ───────────── Validation ───────────── */

export interface CleanFoodInput {
  name: string;
  group: string | null;
  state: FoodState;
  basis: ReferenceBasis;
  densityGPerMl: string | null;
  per100: Partial<Record<NutrientCode, string>>;
  portions: { label: string; grams: string }[];
  aliases: string[];
  notes: string | null;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Turns untrusted JSON into a clean food, or throws a 400 that names the problem. Missing numbers stay missing. */
export function cleanFoodInput(raw: unknown): CleanFoodInput {
  const d = (raw ?? {}) as Partial<FoodInput>;
  const name = text(d.name, 160);
  if (!name) throw new HttpError(400, "Give the food a name.");
  const state = d.state as FoodState | undefined;
  if (!state || !FOOD_STATES.includes(state)) throw new HttpError(400, "Choose the food's state (raw, cooked, as served…).");
  const basis: ReferenceBasis = d.basis === "per_100_ml" ? "per_100_ml" : "per_100_g";

  const per100: Partial<Record<NutrientCode, string>> = {};
  const source = (d.per100 ?? {}) as Record<string, unknown>;
  for (const code of Object.keys(source)) {
    if (!isNutrientCode(code)) throw new HttpError(400, `Unknown nutrient "${code}".`);
    const value = source[code];
    if (value == null || value === "") continue;
    const parsed = Decimal.parse(typeof value === "number" ? value : String(value).trim());
    if (!parsed) throw new HttpError(400, `${code.replace(/_/g, " ")} is not a number.`);
    per100[code] = parsed.toString();
  }
  for (const code of CORE_NUTRIENTS) {
    if (per100[code] == null) throw new HttpError(400, `Enter ${code === "energy_kcal" ? "energy (kcal)" : code.replace(/_g$/, "").replace(/_/g, " ")} per 100 ${basis === "per_100_ml" ? "ml" : "g"}. Use 0 only if it is really zero.`);
  }
  const bounds = checkPhysicalBounds(per100);
  if (bounds) throw new HttpError(400, `These values can't be right: ${bounds}.`);
  const energy = checkEnergyConsistency(per100);
  if (!energy.ok) throw new HttpError(400, `Check the numbers: ${energy.reason}.`);

  const portions: { label: string; grams: string }[] = [];
  const labels = new Set<string>();
  for (const p of Array.isArray(d.portions) ? d.portions : []) {
    const label = text((p as { label?: unknown })?.label, 60);
    const grams = Decimal.parse(String((p as { grams?: unknown })?.grams ?? "").trim());
    if (!label) continue;
    if (!grams || grams.compare(0) <= 0 || grams.compare(5000) > 0) throw new HttpError(400, `"${label}" needs a weight in grams between 0 and 5000.`);
    if (labels.has(label.toLowerCase())) continue;
    labels.add(label.toLowerCase());
    portions.push({ label, grams: grams.toString() });
    if (portions.length >= MAX_FOOD_PORTIONS) break;
  }

  const aliases: string[] = [];
  const seen = new Set<string>([foodKey(name)]);
  for (const a of Array.isArray(d.aliases) ? d.aliases : []) {
    const alias = text(a, 120);
    const key = foodKey(alias);
    if (!alias || !key || seen.has(key)) continue;
    seen.add(key);
    aliases.push(alias);
    if (aliases.length >= MAX_FOOD_ALIASES) break;
  }

  let densityGPerMl: string | null = null;
  if (d.densityGPerMl != null && d.densityGPerMl !== "") {
    const density = Decimal.parse(String(d.densityGPerMl).trim());
    if (!density || density.compare(0) <= 0 || density.compare(5) > 0) throw new HttpError(400, "Density must be between 0 and 5 g per ml.");
    densityGPerMl = density.toString();
  }

  return { name, group: text(d.group, 60) || null, state, basis, densityGPerMl, per100, portions, aliases, notes: text(d.notes, 500) || null };
}

/* ───────────── Writes (own foods only) ───────────── */

interface WriteProvenance {
  sourceId: "user" | "ai";
  sourceRef: string | null;
  method: FactMethod;
  portionMethod: FoodPortion["method"];
  status: "active" | "provisional";
}

async function insertAliases(foodId: string, name: string, aliases: string[], verified: boolean) {
  const rows: { alias: string; key: string; type: string }[] = [];
  const nameKey = foodKey(name);
  if (nameKey) rows.push({ alias: name, key: nameKey, type: "canonical" });
  for (const alias of aliases) {
    const key = foodKey(alias);
    if (key && !rows.some((r) => r.key === key)) rows.push({ alias, key, type: "common" });
  }
  if (!rows.length) return;
  await query(
    `INSERT INTO nutrition.food_aliases (food_id, alias, alias_key, language, alias_type, verified)
     SELECT $1::uuid, r.alias, r.alias_key, 'und', r.alias_type, $5
       FROM unnest($2::text[], $3::text[], $4::text[]) AS r(alias, alias_key, alias_type)
     ON CONFLICT (food_id, alias_key) DO NOTHING`,
    [foodId, rows.map((r) => r.alias), rows.map((r) => r.key), rows.map((r) => r.type), verified],
  );
}

/** Closes the live facts that changed and inserts the new values as a new version. Unchanged facts keep their history. */
async function writeFacts(foodId: string, userId: string, per100: Partial<Record<NutrientCode, string>>, basis: ReferenceBasis, prov: WriteProvenance) {
  const codes = NUTRIENT_CODES.filter((code) => per100[code] != null);
  const values = codes.map((code) => per100[code]!);
  await query(
    `UPDATE nutrition.food_nutrient_facts x SET valid_to = now()
       FROM unnest($2::text[], $3::text[]) AS r(code, value)
      WHERE x.food_id = $1::uuid AND x.valid_to IS NULL AND x.nutrient_code = r.code
        AND (x.value_per_100 <> r.value::numeric OR x.reference_basis <> $4)`,
    [foodId, codes, values, basis],
  );
  // Facts the person removed (now blank) are closed too: a missing value must not keep an old number alive.
  await query(`UPDATE nutrition.food_nutrient_facts SET valid_to = now() WHERE food_id = $1::uuid AND valid_to IS NULL AND NOT (nutrient_code = ANY($2::text[]))`, [foodId, codes]);
  await query(
    `INSERT INTO nutrition.food_nutrient_facts (food_id, nutrient_code, value_per_100, reference_basis, original_value, original_unit, carbohydrate_basis, method, quality_status, source_id, source_ref, created_by_user_id)
     SELECT $1::uuid, r.code, r.value::numeric, $4, r.value::numeric, n.unit, CASE WHEN r.code = 'carbohydrate_g' THEN 'available' END, $5, 'provisional', $6, $7, $8::uuid
       FROM unnest($2::text[], $3::text[]) AS r(code, value)
       JOIN nutrition.nutrients n ON n.code = r.code
     ON CONFLICT (food_id, nutrient_code) WHERE valid_to IS NULL DO NOTHING`,
    [foodId, codes, values, basis, prov.method, prov.sourceId, prov.sourceRef, userId],
  );
}

async function writePortions(foodId: string, state: FoodState, portions: { label: string; grams: string }[], prov: WriteProvenance) {
  const labels = portions.map((p) => p.label.toLowerCase());
  await query(`UPDATE nutrition.food_portions SET retired_at = now() WHERE food_id = $1::uuid AND retired_at IS NULL AND NOT (lower(label) = ANY($2::text[]))`, [foodId, labels]);
  if (!portions.length) return;
  // A portion whose weight changed is retired and re-added so the old weight stays on record.
  await query(
    `UPDATE nutrition.food_portions p SET retired_at = now()
       FROM unnest($2::text[], $3::text[]) AS r(label, grams)
      WHERE p.food_id = $1::uuid AND p.retired_at IS NULL AND lower(p.label) = lower(r.label) AND p.grams <> r.grams::numeric`,
    [foodId, portions.map((p) => p.label), portions.map((p) => p.grams)],
  );
  await query(
    `INSERT INTO nutrition.food_portions (food_id, label, unit_code, grams, preparation_state, measurement_method, confidence_status, sort_order, source_id)
     SELECT $1::uuid, r.label, NULLIF(regexp_replace(lower(split_part(regexp_replace(r.label, '^[0-9½¼¾.\\s/]+', ''), ' ', 1)), '[^a-z]', '', 'g'), ''), r.grams::numeric, $4, $5, 'provisional', r.ord - 1, $6
       FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS r(label, grams, ord)
     ON CONFLICT (food_id, lower(label)) WHERE retired_at IS NULL DO NOTHING`,
    [foodId, portions.map((p) => p.label), portions.map((p) => p.grams), state, prov.portionMethod, prov.sourceId],
  );
}

async function ownedFood(userId: string, id: string): Promise<FoodRecord> {
  if (!UUID.test(id)) throw new HttpError(404, "That food doesn't exist.");
  const food = await getFood(userId, id);
  if (!food) throw new HttpError(404, "That food doesn't exist.");
  if (food.owner !== "mine") throw new HttpError(403, "Reference foods can't be edited. Add your own version instead.");
  return food;
}

/** A food this person typed in. Usable straight away; its numbers are marked as entered by them. */
export async function createFood(userId: string, raw: unknown): Promise<FoodRecord> {
  await ensureReferenceFoods();
  const input = cleanFoodInput(raw);
  const prov: WriteProvenance = { sourceId: "user", sourceRef: null, method: "user_entered", portionMethod: "user_entered", status: "active" };
  return insertFood(userId, input, prov, true);
}

async function insertFood(userId: string, input: CleanFoodInput, prov: WriteProvenance, verifiedAliases: boolean): Promise<FoodRecord> {
  const [{ id }] = await query<{ id: string }>(
    `INSERT INTO nutrition.foods (canonical_name, food_group, state, density_g_per_ml, owner_user_id, source_id, source_ref, status, confirmed_at, notes)
     VALUES ($1, $2, $3, $4::numeric, $5::uuid, $6, $7, $8, CASE WHEN $8 = 'active' THEN now() END, $9)
     RETURNING id`,
    [input.name, input.group, input.state, input.densityGPerMl, userId, prov.sourceId, prov.sourceRef, prov.status, input.notes],
  );
  await insertAliases(id, input.name, input.aliases, verifiedAliases);
  await writeFacts(id, userId, input.per100, input.basis, prov);
  await writePortions(id, input.state, input.portions, prov);
  const food = await getFood(userId, id);
  if (!food) throw new HttpError(500, "The food was not saved.");
  return food;
}

/**
 * An AI estimate kept for this person only, waiting for their confirmation. If they already have a food under
 * the same phrase, that one is returned instead so a phrase never produces two provisional copies.
 */
export async function saveAiProposal(userId: string, phraseKey: string, food: Food): Promise<FoodRecord> {
  await ensureReferenceFoods();
  const existing = await findFoodsByKey(userId, [phraseKey]);
  const mine = existing.get(phraseKey);
  if (mine) return mine;
  const input = cleanFoodInput({
    name: food.name,
    group: food.category,
    state: "as_served",
    per100: { energy_kcal: String(food.per100g.calories), protein_g: String(food.per100g.proteinG), carbohydrate_g: String(food.per100g.carbsG), fat_g: String(food.per100g.fatG), fibre_g: String(food.per100g.fiberG) },
    portions: food.servings.map((s) => ({ label: s.label, grams: String(s.grams) })),
    aliases: [phraseKey, ...(food.aliases ?? [])],
    notes: food.source ? `Reference given by the model: ${food.source}` : null,
  } satisfies FoodInput);
  const prov: WriteProvenance = { sourceId: "ai", sourceRef: food.source ?? null, method: "ai_estimate", portionMethod: "ai_estimate", status: "provisional" };
  return insertFood(userId, input, prov, false);
}

/** The owner edits name, state, values or portions. Values become a new version; the old ones stay closed, not deleted. */
export async function updateFood(userId: string, id: string, raw: unknown): Promise<FoodRecord> {
  const current = await ownedFood(userId, id);
  const input = cleanFoodInput(raw);
  const prov: WriteProvenance = { sourceId: "user", sourceRef: null, method: "user_entered", portionMethod: "user_entered", status: "active" };
  await query(
    `UPDATE nutrition.foods SET canonical_name = $2, food_group = $3, state = $4, density_g_per_ml = $5::numeric, notes = $6, status = 'active', confirmed_at = COALESCE(confirmed_at, now()), updated_at = now()
      WHERE id = $1::uuid AND owner_user_id = $7::uuid`,
    [id, input.name, input.group, input.state, input.densityGPerMl, input.notes, userId],
  );
  if (input.name !== current.name || input.aliases.length) {
    await query(`UPDATE nutrition.food_aliases SET alias_type = 'common' WHERE food_id = $1::uuid AND alias_type = 'canonical'`, [id]);
    await insertAliases(id, input.name, input.aliases, true);
    await query(`UPDATE nutrition.food_aliases SET alias_type = 'canonical' WHERE food_id = $1::uuid AND alias_key = $2`, [id, foodKey(input.name)]);
  }
  await writeFacts(id, userId, input.per100, input.basis, prov);
  await writePortions(id, input.state, input.portions, prov);
  const food = await getFood(userId, id);
  if (!food) throw new HttpError(500, "The food was not saved.");
  return food;
}

/** The owner accepts an AI proposal as it stands. Edits go through `updateFood`, which also confirms. */
export async function confirmFood(userId: string, id: string): Promise<FoodRecord> {
  const current = await ownedFood(userId, id);
  if (current.status === "active") return current;
  await query(`UPDATE nutrition.foods SET status = 'active', confirmed_at = now(), updated_at = now() WHERE id = $1::uuid AND owner_user_id = $2::uuid`, [id, userId]);
  await query(`UPDATE nutrition.food_aliases SET verified = TRUE WHERE food_id = $1::uuid`, [id]);
  const food = await getFood(userId, id);
  if (!food) throw new HttpError(500, "The food was not saved.");
  return food;
}

/** Hides the food from search. Meals that already logged it keep their snapshot and still resolve by id. */
export async function retireFood(userId: string, id: string): Promise<void> {
  await ownedFood(userId, id);
  await query(`UPDATE nutrition.foods SET status = 'retired', updated_at = now() WHERE id = $1::uuid AND owner_user_id = $2::uuid`, [id, userId]);
}

/* ───────────── Adapter for the existing app ───────────── */

/** The shape the phone already understands (floats, servings). Only for the legacy paths; new screens use FoodRecord. */
export function toLegacyFood(record: FoodRecord): Food {
  const n = (code: NutrientCode) => (record.per100[code] != null ? Decimal.from(record.per100[code]!).toNumber() : 0);
  return {
    id: record.id,
    name: record.name,
    category: record.group ?? "Other",
    aliases: record.aliases,
    per100g: { calories: n("energy_kcal"), proteinG: n("protein_g"), carbsG: n("carbohydrate_g"), fatG: n("fat_g"), fiberG: n("fibre_g") },
    servings: record.portions.map((p) => ({ id: p.id, label: p.label, grams: Decimal.from(p.grams).toNumber() })),
    custom: record.owner === "mine",
    source: record.source.ref ?? record.source.name,
    priority: record.owner === "mine" ? 3 : record.quality === "verified" ? 2 : 1,
  };
}
