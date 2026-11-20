"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChefHat, Pencil, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { Decimal } from "@/calculations/decimal";
import { NUTRIENT_BY_CODE, type NutrientAmounts, type NutrientCode, displayValue } from "@/calculations/nutrition-math";
import { type IngredientUnit, servingFromWeight } from "@/calculations/recipe-math";
import { localMinutes, zonedInstant } from "@/lib/date";
import { getFood, resolvePhrase, searchFoods } from "@/lib/food-api";
import { FOOD_STATES, FOOD_STATE_LABELS, type FoodRecord, type FoodState } from "@/lib/food-db";
import { useToday } from "@/lib/hooks";
import { archiveRecipe, calculateRecipe, createRecipe, listMyRecipes, updateRecipe } from "@/lib/recipe-api";
import { MAX_RECIPE_INGREDIENTS, type RecipeIngredientRecord, type RecipeInput, type RecipeNutrition, type RecipeRecord, type YieldMethod } from "@/lib/recipe-db";
import { markAiConsentNeeded } from "@/lib/session";
import { actions, newId, useAppState } from "@/lib/store";
import type { LocalDate, MealItem } from "@/lib/types";
import { AiConsentCard, useAiConsentNeeded } from "../ai-consent";
import { cn } from "../ui";

const DEBOUNCE_MS = 300;
const SHOWN: NutrientCode[] = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sodium_mg", "saturated_fat_g", "sugars_g"];
const fmt = (value: string | null | undefined, places = 1) => (value == null ? "–" : Decimal.from(value).round(places).toString());
/** Clock time in the person's zone, read only when they tap Add (never during render). */
const minutesNow = (timezone: string) => localMinutes(Date.now(), timezone);

const YIELD_LABEL: Record<YieldMethod, string> = { measured: "weighed the finished dish", documented: "from a recipe that states the weight", estimated: "my estimate" };

/* ───────────── Pieces ───────────── */

function NutrientGrid({ amounts, title }: { amounts: NutrientAmounts; title: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[12px] font-semibold text-white/70">{title}</p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] min-[360px]:grid-cols-3">
        {SHOWN.map((code) => {
          const value = amounts.values[code];
          const n = NUTRIENT_BY_CODE[code];
          if (value == null && !n.required) return null;
          return (
            <div key={code} className="flex min-w-0 items-baseline justify-between gap-2 rounded-control bg-white/[0.04] px-2 py-1.5">
              <dt className="truncate text-white/60">{n.name}</dt>
              <dd className="shrink-0 tabular-nums text-white">{value != null ? `${displayValue(code, value)} ${n.unit}` : "not known"}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function Warnings({ nutrition }: { nutrition: RecipeNutrition }) {
  if (!nutrition.warnings.length) return null;
  return (
    <ul className="grid min-w-0 gap-1 text-[11px] leading-snug text-amber-200/90">
      {nutrition.warnings.map((w, i) => (
        <li key={`${w.code}-${w.ingredientKey ?? i}`} className="break-words">
          {w.message}
        </li>
      ))}
    </ul>
  );
}

/** One ingredient while it is being built: the food record plus what the person typed. */
interface Line {
  key: string;
  food: FoodRecord;
  quantity: string;
  unit: IngredientUnit;
  portionId: string | null;
  optional: boolean;
}

function FoodPicker({ onPick, onClose }: { onPick: (food: FoodRecord) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [foods, setFoods] = useState<FoodRecord[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askedConsent, setAskedConsent] = useState(false);
  const needsConsent = useAiConsentNeeded();
  const query = text.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      searchFoods(query, controller.signal)
        .then((r) => {
          setFoods(r.foods);
          setError(null);
        })
        .catch((err: unknown) => !controller.signal.aborted && setError(err instanceof Error ? err.message : "Search failed."))
        .finally(() => !controller.signal.aborted && setSearching(false));
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function estimate() {
    if (needsConsent) {
      setAskedConsent(true);
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const { ai, results } = await resolvePhrase(query);
      const record = results[0]?.record;
      if (record) setFoods([record]);
      else if (results[0]?.status === "not_food") setError(`"${query}" doesn't look like an ingredient.`);
      else setError(ai ? "No estimate came back." : "AI estimates aren't available right now.");
    } catch (err) {
      if (err instanceof Error && (err as { code?: string }).code === "ai_consent_required") {
        markAiConsentNeeded();
        setAskedConsent(true);
      } else setError(err instanceof Error ? err.message : "The estimate didn't come back.");
    } finally {
      setAiBusy(false);
    }
  }

  const visible = query.length >= 2 ? foods : null;
  return (
    <div className="grid min-w-0 max-w-full gap-2 rounded-card border border-[#CDCBCA]/20 bg-white/[0.03] p-3">
      <div className="flex items-center gap-2">
        <label className="relative block min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" aria-hidden />
          <input className="field pl-9 text-[16px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="rice, toor dal, oil…" maxLength={160} aria-label="Search ingredient" autoComplete="off" autoFocus />
        </label>
        <button type="button" onClick={onClose} aria-label="Close ingredient search" className="btn-ghost h-11 px-3">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {visible && visible.length > 0 && (
        <div className="grid max-h-64 min-w-0 gap-1.5 overflow-y-auto" aria-busy={searching}>
          {visible.map((food) => {
            const provisional = food.status === "provisional";
            return (
              <button key={food.id} type="button" disabled={provisional} onClick={() => onPick(food)} className={cn("flex w-full min-w-0 items-center gap-2 rounded-control border border-[#CDCBCA]/15 px-3 py-2 text-left", provisional && "opacity-60")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{food.name}</span>
                  <span className="block truncate text-[11px] text-white/55">
                    {FOOD_STATE_LABELS[food.state]}
                    {food.owner === "mine" ? " · yours" : ""}
                    {provisional ? " · confirm it in Find a food first" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-white/60">{displayValue("energy_kcal", food.per100.energy_kcal) ?? "–"} kcal/100</span>
              </button>
            );
          })}
        </div>
      )}
      {visible && visible.length === 0 && !searching && (
        <div className="grid gap-2 text-[12px] text-white/70">
          <p>Nothing in the food database for “{query}”.</p>
          <button type="button" onClick={estimate} disabled={aiBusy} className="btn-ghost h-10 w-fit px-3 text-[13px]">
            <Sparkles className="size-4 text-[#D41514]" aria-hidden /> {aiBusy ? "Estimating…" : "Estimate with AI"}
          </button>
          <p className="text-[11px] text-white/45">An AI estimate is saved as your own food marked “to confirm”. Confirm it under Find a food, then add it here.</p>
        </div>
      )}
      {askedConsent && needsConsent && <AiConsentCard />}
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function LineRow({ line, onChange, onRemove }: { line: Line; onChange: (line: Line) => void; onRemove: () => void }) {
  const ml = line.food.basis === "per_100_ml" || line.food.densityGPerMl != null;
  return (
    <div className="grid min-w-0 max-w-full gap-2 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-[13px] font-semibold">{line.food.name}</p>
          <p className="text-[11px] text-white/55">
            {FOOD_STATE_LABELS[line.food.state]}
            {line.food.owner === "mine" ? " · yours" : ""}
          </p>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remove ${line.food.name}`} className="btn-ghost h-9 shrink-0 px-2 text-white/60">
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input className="field w-24 min-w-0 text-[16px] tabular-nums" inputMode="decimal" value={line.quantity} onChange={(e) => onChange({ ...line, quantity: e.target.value })} aria-label={`Quantity of ${line.food.name}`} />
        <select
          className="field min-w-0 flex-1 text-[16px]"
          value={line.unit === "portion" ? `p:${line.portionId}` : line.unit}
          onChange={(e) => {
            const v = e.target.value;
            if (v.startsWith("p:")) onChange({ ...line, unit: "portion", portionId: v.slice(2) });
            else onChange({ ...line, unit: v as IngredientUnit, portionId: null });
          }}
          aria-label={`Unit for ${line.food.name}`}
        >
          <option value="g">g</option>
          {ml && <option value="ml">ml</option>}
          {line.food.portions.map((p) => (
            <option key={p.id} value={`p:${p.id}`}>
              {p.label} ({fmt(p.grams)} g)
            </option>
          ))}
        </select>
        <label className="flex shrink-0 items-center gap-1.5 text-[12px] text-white/60">
          <input type="checkbox" checked={line.optional} onChange={(e) => onChange({ ...line, optional: e.target.checked })} /> optional
        </label>
      </div>
    </div>
  );
}

/* ───────────── Builder ───────────── */

function toInput(name: string, cuisine: string, method: FoodState, lines: Line[], yieldState: { weight: string; servings: string; fat: string; method: YieldMethod | "" }): RecipeInput | null {
  if (!lines.length) return null;
  for (const l of lines) {
    const q = Decimal.parse(l.quantity.trim());
    if (!q || q.compare(0) <= 0) return null;
    if (l.unit === "portion" && !l.portionId) return null;
  }
  const num = (s: string) => (s.trim() ? s.trim() : null);
  return {
    name: name.trim() || "Untitled",
    cuisine: cuisine.trim() || null,
    preparationMethod: method,
    ingredients: lines.map((l) => ({ foodId: l.food.id, quantity: l.quantity.trim(), unit: l.unit, portionId: l.portionId, optional: l.optional })),
    yield: { finalCookedWeightG: num(yieldState.weight), servingCount: num(yieldState.servings), discardedFatG: num(yieldState.fat), yieldMethod: yieldState.method || null },
  };
}

export function RecipeBuilder({ recipe, onSaved, onCancel }: { recipe: RecipeRecord | null; onSaved: (recipe: RecipeRecord) => void; onCancel: () => void }) {
  const [name, setName] = useState(recipe?.name ?? "");
  const [cuisine, setCuisine] = useState(recipe?.cuisine ?? "");
  const [method, setMethod] = useState<FoodState>(recipe?.preparationMethod ?? "cooked");
  const [lines, setLines] = useState<Line[]>([]);
  const [loadingLines, setLoadingLines] = useState(recipe != null);
  const [yieldState, setYieldState] = useState({ weight: recipe?.yield.finalCookedWeightG ?? "", servings: recipe?.yield.servingCount ?? "", fat: recipe?.yield.discardedFatG ?? "", method: (recipe?.yield.yieldMethod ?? "") as YieldMethod | "" });
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState<{ forInput: string; nutrition: RecipeNutrition; ingredients: RecipeIngredientRecord[] } | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  // Editing: fetch the food records behind the saved ingredients so units and portions can be changed.
  useEffect(() => {
    if (!recipe) return;
    let alive = true;
    Promise.all(recipe.ingredients.map((i) => getFood(i.foodId).then((r) => r.food).catch(() => null)))
      .then((foods) => {
        if (!alive) return;
        const next: Line[] = [];
        recipe.ingredients.forEach((i, idx) => {
          const food = foods[idx];
          if (food) next.push({ key: `l${++seq.current}`, food, quantity: i.quantity, unit: i.unit, portionId: i.portion?.id ?? null, optional: i.optional });
        });
        if (next.length < recipe.ingredients.length) setError("Some ingredients are no longer available and were left out. Add a replacement before saving.");
        setLines(next);
      })
      .catch(() => {
        if (alive) setError("Those ingredients could not be loaded.");
      })
      .finally(() => alive && setLoadingLines(false));
    return () => {
      alive = false;
    };
  }, [recipe]);

  const input = useMemo(() => toInput(name, cuisine, method, lines, yieldState), [name, cuisine, method, lines, yieldState]);
  const inputKey = input ? JSON.stringify({ ...input, name: "", cuisine: null }) : null;

  useEffect(() => {
    if (!input || !inputKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setCalculating(true);
      calculateRecipe(input, controller.signal)
        .then((r) => {
          setPreview({ forInput: inputKey, nutrition: r.nutrition, ingredients: r.ingredients });
          setError(null);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setPreview(null);
          setError(err instanceof Error ? err.message : "Could not calculate.");
        })
        .finally(() => !controller.signal.aborted && setCalculating(false));
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputKey]);

  // The last result is shown while a new one is being calculated; it vanishes once the input is no longer complete.
  const shown = preview && (preview.forInput === inputKey || (calculating && inputKey != null)) ? preview : null;
  const ready = shown != null && shown.forInput === inputKey && !calculating && name.trim().length > 0;

  async function save() {
    if (!input || !ready) return;
    setSaving(true);
    setError(null);
    try {
      const r = recipe ? await updateRecipe(recipe.id, input) : await createRecipe(input);
      onSaved(r.recipe);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  function updateLine(key: string, next: Line) {
    setLines((ls) => ls.map((l) => (l.key === key ? next : l)));
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{recipe ? `Edit ${recipe.name}` : "New recipe"}</h2>
        <button type="button" onClick={onCancel} className="text-[12px] font-semibold text-[#CDCBCA]">
          Cancel
        </button>
      </div>

      <input className="field text-[16px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="Recipe name (Sambar, Dal tadka…)" maxLength={160} aria-label="Recipe name" />
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Prepared
          <select className="field text-[16px]" value={method} onChange={(e) => setMethod(e.target.value as FoodState)} aria-label="How the recipe is prepared">
            {FOOD_STATES.filter((s) => s !== "as_packaged").map((s) => (
              <option key={s} value={s}>
                {FOOD_STATE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Cuisine (optional)
          <input className="field text-[16px]" value={cuisine} onChange={(e) => setCuisine(e.target.value)} maxLength={60} placeholder="Andhra, Punjabi…" />
        </label>
      </div>

      <div className="grid min-w-0 gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-semibold">Ingredients {lines.length ? `(${lines.length})` : ""}</p>
          {lines.length < MAX_RECIPE_INGREDIENTS && !picking && (
            <button type="button" onClick={() => setPicking(true)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#CDCBCA]">
              <Plus className="size-3.5" aria-hidden /> Add ingredient
            </button>
          )}
        </div>
        {picking && (
          <FoodPicker
            onPick={(food) => {
              setLines((ls) => [...ls, { key: `l${++seq.current}`, food, quantity: food.portions[0] ? "1" : "100", unit: food.portions[0] ? "portion" : "g", portionId: food.portions[0]?.id ?? null, optional: false }]);
              setPicking(false);
            }}
            onClose={() => setPicking(false)}
          />
        )}
        {loadingLines && <p className="text-[12px] text-white/55">Loading ingredients…</p>}
        {lines.map((line) => (
          <LineRow key={line.key} line={line} onChange={(next) => updateLine(line.key, next)} onRemove={() => setLines((ls) => ls.filter((l) => l.key !== line.key))} />
        ))}
        {!lines.length && !picking && !loadingLines && <p className="text-[12px] text-white/55">Raw amounts as you put them in the pot. Each ingredient comes from the food database with its state (dry dal, raw rice, oil).</p>}
      </div>

      <div className="grid min-w-0 gap-2 rounded-card border border-[#CDCBCA]/15 p-3">
        <p className="text-[13px] font-semibold">Yield</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
            Finished weight (g)
            <input className="field text-[16px] tabular-nums" inputMode="decimal" value={yieldState.weight} onChange={(e) => setYieldState({ ...yieldState, weight: e.target.value })} placeholder="not weighed" />
          </label>
          <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
            Servings
            <input className="field text-[16px] tabular-nums" inputMode="decimal" value={yieldState.servings} onChange={(e) => setYieldState({ ...yieldState, servings: e.target.value })} placeholder="4" />
          </label>
          <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
            Oil left behind (g)
            <input className="field text-[16px] tabular-nums" inputMode="decimal" value={yieldState.fat} onChange={(e) => setYieldState({ ...yieldState, fat: e.target.value })} placeholder="0" />
          </label>
          <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
            Weight is from
            <select className="field text-[16px]" value={yieldState.method} onChange={(e) => setYieldState({ ...yieldState, method: e.target.value as YieldMethod | "" })} disabled={!yieldState.weight.trim()}>
              <option value="">—</option>
              {(Object.keys(YIELD_LABEL) as YieldMethod[]).map((m) => (
                <option key={m} value={m}>
                  {YIELD_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-[11px] leading-snug text-white/45">Without a finished weight the batch is taken as the sum of the ingredients, so per-100 g values can be off for dishes that absorb water or lose it.</p>
      </div>

      {shown && (
        <div className={cn("grid min-w-0 gap-3 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3", calculating && "opacity-60")} aria-busy={calculating}>
          <p className="text-[12px] text-white/60">
            Batch {fmt(shown.nutrition.finalWeightG)} g{shown.nutrition.yieldMethod === "assumed_no_change" ? " (sum of ingredients)" : ""}
            {shown.nutrition.servingCount ? ` · ${fmt(shown.nutrition.servingCount, 2)} servings of ${fmt(shown.nutrition.averageServingWeightG)} g` : ""}
          </p>
          {shown.nutrition.perServing && <NutrientGrid amounts={shown.nutrition.perServing} title="Per serving" />}
          <NutrientGrid amounts={shown.nutrition.per100g} title="Per 100 g" />
          <NutrientGrid amounts={shown.nutrition.totals} title="Whole batch" />
          <Warnings nutrition={shown.nutrition} />
        </div>
      )}
      {!shown && lines.length > 0 && !error && <p className="text-[12px] text-white/55">{calculating ? "Calculating…" : "Enter a quantity above zero for every ingredient to see the values."}</p>}

      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}

      <button type="button" onClick={save} disabled={!ready || saving} className="btn-primary h-11 px-4">
        {saving ? "Saving…" : recipe ? "Save as new version" : "Save recipe"}
      </button>
      {!name.trim() && lines.length > 0 && <p className="text-[11px] text-white/45">Name the recipe to save it.</p>}
      <p className="text-[11px] leading-snug text-white/45">Check the values above before saving: they are what gets logged. Only you can see your recipes. Edits keep the old version for meals already logged.</p>
    </div>
  );
}

/* ───────────── Detail + list ───────────── */

function RecipeDetail({ recipe, date, onLogged, onEdit, onArchived }: { recipe: RecipeRecord; date: LocalDate; onLogged: (summary: string) => void; onEdit: () => void; onArchived: () => void }) {
  const today = useToday();
  const { profile } = useAppState();
  const hasServings = recipe.nutrition.perServing != null;
  const [by, setBy] = useState<"serving" | "grams">(hasServings ? "serving" : "grams");
  const [quantity, setQuantity] = useState(hasServings ? "1" : "150");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qty = Decimal.parse(quantity.trim());
  const valid = qty != null && qty.compare(0) > 0;
  const amounts: NutrientAmounts | null = useMemo(() => {
    if (!valid || !qty) return null;
    if (by === "grams") return servingFromWeight(recipe.nutrition.per100g, qty.toString());
    const ps = recipe.nutrition.perServing;
    if (!ps) return null;
    const values: NutrientAmounts["values"] = {};
    for (const code of Object.keys(ps.values) as NutrientCode[]) {
      const v = ps.values[code];
      if (v != null) values[code] = Decimal.from(v).mul(qty).toString();
    }
    return { values, incomplete: ps.incomplete };
  }, [by, qty, valid, recipe.nutrition]);
  const grams = valid && qty ? (by === "grams" ? qty.toString() : recipe.nutrition.averageServingWeightG ? Decimal.from(recipe.nutrition.averageServingWeightG).mul(qty).toString() : null) : null;

  function addToMeal() {
    if (!amounts || !qty) return;
    const n = (code: NutrientCode) => (amounts.values[code] != null ? Decimal.from(amounts.values[code]!).toNumber() : 0);
    const minutes = date === today ? minutesNow(profile.timezone) : 12 * 60;
    const item: MealItem = {
      id: newId(),
      foodId: recipe.id,
      foodName: recipe.name,
      servingId: by === "serving" ? "serving" : null,
      servingLabel: by === "serving" ? "serving" : "g",
      quantity: qty.toNumber(),
      grams: grams ? Decimal.from(grams).toNumber() : 0,
      meal: "other",
      timestamp: zonedInstant(date, minutes, profile.timezone),
      timezone: profile.timezone,
      date,
      nutrition: { calories: n("energy_kcal"), proteinG: n("protein_g"), carbsG: n("carbohydrate_g"), fatG: n("fat_g"), fiberG: n("fibre_g") },
      source: { type: "recipe", id: recipe.id, version: recipe.nutrition.snapshotId ?? recipe.nutrition.calculatedAt, ...(amounts.incomplete.length ? { incomplete: amounts.incomplete } : {}) },
    };
    actions.addMealItem(item);
    onLogged(`${by === "serving" ? `${qty.toString()} serving${qty.equals(1) ? "" : "s"}` : `${qty.toString()} g`} ${recipe.name}: ${displayValue("energy_kcal", amounts.values.energy_kcal) ?? "–"} kcal · ${displayValue("protein_g", amounts.values.protein_g) ?? "–"} g protein`);
  }

  async function archive() {
    setBusy(true);
    setError(null);
    try {
      await archiveRecipe(recipe.id);
      onArchived();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3">
      <div className="min-w-0">
        <p className="break-words text-[15px] font-semibold">{recipe.name}</p>
        <p className="mt-0.5 text-[12px] text-white/60">
          {FOOD_STATE_LABELS[recipe.preparationMethod]} · v{recipe.version} · batch {fmt(recipe.nutrition.finalWeightG)} g{recipe.nutrition.servingCount ? ` · ${fmt(recipe.nutrition.servingCount, 2)} servings of ${fmt(recipe.nutrition.averageServingWeightG)} g` : ""}
        </p>
      </div>
      <ul className="grid min-w-0 gap-0.5 text-[12px] text-white/70">
        {recipe.ingredients.map((i) => (
          <li key={i.id} className="flex min-w-0 justify-between gap-2">
            <span className="truncate">
              {i.foodName}
              {i.optional ? " (optional)" : ""}
            </span>
            <span className="shrink-0 tabular-nums text-white/55">
              {fmt(i.quantity, 2)} {i.unit === "portion" ? (i.portion?.label ?? "portion") : i.unit}
              {i.grams && i.unit !== "g" ? ` = ${fmt(i.grams)} g` : ""}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex min-w-0 flex-wrap gap-1.5">
        {hasServings && (
          <button type="button" onClick={() => setBy("serving")} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", by === "serving" ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
            by serving · {fmt(recipe.nutrition.averageServingWeightG)} g
          </button>
        )}
        <button type="button" onClick={() => setBy("grams")} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", by === "grams" ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
          by weight (g)
        </button>
      </div>
      <label className="flex min-w-0 items-center gap-2 text-[12px] text-white/60">
        <span className="shrink-0">{by === "serving" ? "How many servings" : "How many g"}</span>
        <input className="field min-w-0 flex-1 text-[16px] tabular-nums" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label={by === "serving" ? "Number of servings" : "Weight in grams"} />
        {by === "serving" && grams && <span className="shrink-0 tabular-nums text-white/55">= {fmt(grams)} g</span>}
      </label>

      {amounts && <NutrientGrid amounts={amounts} title="This portion" />}
      {amounts && amounts.incomplete.length > 0 && <p className="text-[11px] text-amber-200/90">Not known for an ingredient: {amounts.incomplete.map((c) => NUTRIENT_BY_CODE[c].name.toLowerCase()).join(", ")}. The day&apos;s total will be missing it.</p>}
      <Warnings nutrition={recipe.nutrition} />

      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={addToMeal} disabled={!amounts} className="btn-primary h-11 flex-1 px-4">
          <Plus className="size-4" aria-hidden /> Add to meal
        </button>
        <button type="button" onClick={onEdit} aria-label="Edit recipe" className="btn-ghost h-11 px-3">
          <Pencil className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={archive} disabled={busy} aria-label="Remove recipe" className="btn-ghost h-11 px-3 text-white/60">
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Your recipes: build one from database foods, see exact values per serving, and log a serving to the day. */
export function MyRecipes({ date }: { date: LocalDate }) {
  const [recipes, setRecipes] = useState<RecipeRecord[] | null>(null);
  const [selected, setSelected] = useState<RecipeRecord | null>(null);
  const [mode, setMode] = useState<"list" | "new" | "edit">("list");
  const [logged, setLogged] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listMyRecipes()
      .then((r) => alive && setRecipes(r.recipes))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Could not load recipes."));
    return () => {
      alive = false;
    };
  }, []);

  function saved(recipe: RecipeRecord) {
    setRecipes((rs) => [recipe, ...(rs ?? []).filter((r) => r.familyId !== recipe.familyId)]);
    setSelected(recipe);
    setMode("list");
  }

  if (mode === "new" || (mode === "edit" && selected)) {
    return <RecipeBuilder recipe={mode === "edit" ? selected : null} onSaved={saved} onCancel={() => setMode("list")} />;
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-[15px] font-semibold">
          <ChefHat className="size-4 text-[#CDCBCA]" aria-hidden /> Your recipes
        </h2>
        <button type="button" onClick={() => setMode("new")} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#CDCBCA]">
          <Plus className="size-3.5" aria-hidden /> New recipe
        </button>
      </div>
      {recipes == null && !error && <p className="text-[12px] text-white/55">Loading…</p>}
      {recipes && recipes.length === 0 && <p className="text-sm text-white/55">Build a dish from database foods once, then log a serving in one tap. Exact values, no guessing.</p>}
      {recipes && recipes.length > 0 && (
        <div className="grid min-w-0 gap-2">
          {recipes.map((r) => (
            <button key={r.id} type="button" onClick={() => setSelected(selected?.id === r.id ? null : r)} className={cn("flex w-full min-w-0 max-w-full items-center gap-3 rounded-card border px-3 py-2.5 text-left", selected?.id === r.id ? "border-[#D41514]/50 bg-[#D41514]/10" : "border-[#CDCBCA]/15 bg-white/[0.03]")}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{r.name}</p>
                <p className="mt-0.5 truncate text-[11px] text-white/55">
                  {r.ingredients.length} ingredients · {FOOD_STATE_LABELS[r.preparationMethod]}
                  {r.nutrition.servingCount ? ` · ${fmt(r.nutrition.servingCount, 2)} servings` : ""}
                </p>
              </div>
              <p className="shrink-0 text-right text-[12px] tabular-nums text-white/70">
                {displayValue("energy_kcal", (r.nutrition.perServing ?? r.nutrition.per100g).values.energy_kcal) ?? "–"} kcal
                <span className="block text-[10px] text-white/45">{r.nutrition.perServing ? "per serving" : "per 100 g"}</span>
              </p>
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      {logged && <p className="text-sm leading-snug text-[#CDCBCA]">Added {logged}.</p>}
      {selected && (
        <RecipeDetail
          key={selected.id}
          recipe={selected}
          date={date}
          onLogged={setLogged}
          onEdit={() => setMode("edit")}
          onArchived={() => {
            setRecipes((rs) => (rs ?? []).filter((r) => r.familyId !== selected.familyId));
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}
