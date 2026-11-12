"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Check, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { Decimal } from "@/calculations/decimal";
import { NUTRIENT_BY_CODE, type NutrientCode, amountsFor, displayValue, portionGrams } from "@/calculations/nutrition-math";
import { localMinutes, zonedInstant } from "@/lib/date";
import { confirmFood, listMyFoods, resolvePhrase, retireFood, searchFoods } from "@/lib/food-api";
import { FOOD_STATE_LABELS, type FoodRecord } from "@/lib/food-db";
import { useToday } from "@/lib/hooks";
import { markAiConsentNeeded } from "@/lib/session";
import { actions, newId, useAppState } from "@/lib/store";
import type { LocalDate, MealItem } from "@/lib/types";
import { AiConsentCard, useAiConsentNeeded } from "../ai-consent";
import { cn } from "../ui";
import { FoodForm } from "./food-form";

const DEBOUNCE_MS = 250;
const GRAMS = "__grams";

/** Grams for labels: at most one decimal, no trailing zero. */
const fmtGrams = (value: string) => Decimal.from(value).round(1).toString();

const METHOD_LABEL: Record<FoodRecord["facts"][number]["method"], string> = {
  analysed: "laboratory analysis",
  calculated_from_recipe: "calculated from the standard recipe",
  derived_from_energy: "energy per serving with typical macro ratios",
  label: "nutrition label",
  ai_estimate: "AI estimate",
  user_entered: "entered by you",
};

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "mine" | "warn" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]",
        tone === "neutral" && "bg-white/[0.08] text-white/70",
        tone === "mine" && "bg-[#D41514]/15 text-[#ff8a89]",
        tone === "warn" && "bg-amber-400/15 text-amber-200",
      )}
    >
      {children}
    </span>
  );
}

function FoodRow({ food, selected, onSelect }: { food: FoodRecord; selected: boolean; onSelect: () => void }) {
  const kcal = displayValue("energy_kcal", food.per100["energy_kcal"]);
  return (
    <button type="button" onClick={onSelect} className={cn("flex w-full min-w-0 max-w-full items-center gap-3 rounded-card border px-3 py-2.5 text-left", selected ? "border-[#D41514]/50 bg-[#D41514]/10" : "border-[#CDCBCA]/15 bg-white/[0.03]")}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold">{food.name}</p>
        <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-white/55">
          <span>{FOOD_STATE_LABELS[food.state]}</span>
          {food.group && <span className="truncate">· {food.group}</span>}
          {food.owner === "mine" && <Badge tone="mine">yours</Badge>}
          {food.status === "provisional" && <Badge tone="warn">to confirm</Badge>}
          {food.quality !== "verified" && food.status !== "provisional" && <Badge tone="warn">{food.quality}</Badge>}
        </p>
      </div>
      <p className="shrink-0 text-right text-[12px] tabular-nums text-white/70">
        {kcal ?? "–"} kcal
        <span className="block text-[10px] text-white/45">per 100 {food.basis === "per_100_ml" ? "ml" : "g"}</span>
      </p>
    </button>
  );
}

function FoodDetail({ food, date, onLogged, onEdit, onChanged, onRemoved }: { food: FoodRecord; date: LocalDate; onLogged: (summary: string) => void; onEdit: () => void; onChanged: (food: FoodRecord) => void; onRemoved: () => void }) {
  const today = useToday();
  const { profile } = useAppState();
  const [portionId, setPortionId] = useState<string>(() => food.portions[0]?.id ?? GRAMS);
  const [quantity, setQuantity] = useState<string>(() => (food.portions[0] ? "1" : "100"));
  const [busy, setBusy] = useState<"confirm" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unit = food.basis === "per_100_ml" ? "ml" : "g";

  const portion = food.portions.find((p) => p.id === portionId) ?? null;
  const qty = Decimal.parse(quantity.trim());
  const amount = qty && qty.compare(0) > 0 ? (portion ? portionGrams(qty, portion.grams) : qty.toString()) : null;
  const amounts = useMemo(() => (amount ? amountsFor(food.per100, amount) : null), [food.per100, amount]);
  const shown: NutrientCode[] = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sodium_mg", "saturated_fat_g", "sugars_g"];
  const incomplete = amounts?.incomplete ?? [];

  function addToMeal() {
    if (!amounts || !amount) return;
    const n = (code: NutrientCode) => (amounts.values[code] != null ? Decimal.from(amounts.values[code]!).toNumber() : 0);
    const minutes = date === today ? localMinutes(Date.now(), profile.timezone) : 12 * 60;
    const stamp = zonedInstant(date, minutes, profile.timezone);
    const item: MealItem = {
      id: newId(),
      foodId: food.id,
      foodName: food.name,
      servingId: portion?.id ?? null,
      servingLabel: portion?.label ?? unit,
      quantity: qty!.toNumber(),
      grams: Decimal.from(amount).toNumber(),
      meal: "other",
      timestamp: stamp,
      timezone: profile.timezone,
      date,
      nutrition: { calories: n("energy_kcal"), proteinG: n("protein_g"), carbsG: n("carbohydrate_g"), fatG: n("fat_g"), fiberG: n("fibre_g") },
      source: { type: "food", id: food.id, version: food.updatedAt, ...(incomplete.length ? { incomplete } : {}) },
    };
    actions.addMealItem(item);
    onLogged(`${portion ? `${qty!.toString()} × ${portion.label}` : `${amount} ${unit}`} ${food.name}: ${displayValue("energy_kcal", amounts.values.energy_kcal) ?? "–"} kcal · ${displayValue("protein_g", amounts.values.protein_g) ?? "–"} g protein`);
  }

  async function confirm() {
    setBusy("confirm");
    setError(null);
    try {
      onChanged((await confirmFood(food.id)).food);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    setError(null);
    try {
      await retireFood(food.id);
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    } finally {
      setBusy(null);
    }
  }

  const facts = food.facts.filter((f) => NUTRIENT_BY_CODE[f.code].required);
  const methods = [...new Set(facts.map((f) => METHOD_LABEL[f.method]))];

  return (
    <div className="grid min-w-0 max-w-full gap-3 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3">
      <div className="min-w-0">
        <p className="break-words text-[15px] font-semibold">{food.name}</p>
        <p className="mt-0.5 text-[12px] text-white/60">
          Values for the food <span className="text-white">{FOOD_STATE_LABELS[food.state]}</span>, per 100 {unit}
          {food.basis === "per_100_ml" && food.densityGPerMl ? ` (density ${food.densityGPerMl} g/ml)` : ""}.
        </p>
      </div>

      {food.status === "provisional" && (
        <div className="rounded-card bg-amber-400/10 px-3 py-2.5 text-[12px] leading-snug text-amber-100 ring-1 ring-inset ring-amber-300/20">
          <p className="font-semibold">Proposed by AI. Check the numbers before you use it.</p>
          <p className="mt-0.5">Compare with the pack label or a recipe you trust, then confirm or edit. Only you can see this food.</p>
        </div>
      )}

      <div className="flex min-w-0 flex-wrap gap-1.5">
        {food.portions.map((p) => (
          <button key={p.id} type="button" onClick={() => setPortionId(p.id)} className={cn("max-w-full truncate rounded-full border px-3 py-1.5 text-[12px] font-semibold", portionId === p.id ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
            {p.label} · {fmtGrams(p.grams)} g
          </button>
        ))}
        <button type="button" onClick={() => setPortionId(GRAMS)} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", portionId === GRAMS ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
          by {unit}
        </button>
      </div>

      <label className="flex min-w-0 items-center gap-2 text-[12px] text-white/60">
        <span className="shrink-0">{portion ? "How many" : `How many ${unit}`}</span>
        <input className="field min-w-0 flex-1 text-[16px] tabular-nums" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label={portion ? `Number of ${portion.label}` : `Amount in ${unit}`} />
        {portion && amount && <span className="shrink-0 tabular-nums text-white/55">= {fmtGrams(amount)} g</span>}
      </label>

      {amounts && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] min-[360px]:grid-cols-3">
          {shown.map((code) => {
            const value = amounts.values[code];
            if (value == null && !NUTRIENT_BY_CODE[code].required) return null;
            const n = NUTRIENT_BY_CODE[code];
            return (
              <div key={code} className="flex min-w-0 items-baseline justify-between gap-2 rounded-control bg-white/[0.04] px-2 py-1.5">
                <dt className="truncate text-white/60">{n.name}</dt>
                <dd className="shrink-0 tabular-nums text-white">{value != null ? `${displayValue(code, value)} ${n.unit}` : "not known"}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {incomplete.length > 0 && <p className="text-[11px] text-amber-200/90">Not known for this food: {incomplete.map((c) => NUTRIENT_BY_CODE[c].name.toLowerCase()).join(", ")}. The day&apos;s total will be missing it.</p>}

      <p className="text-[11px] leading-snug text-white/45">
        Source: {food.source.ref ?? food.source.name}
        {methods.length ? ` · ${methods.join("; ")}` : ""} · {food.quality === "verified" ? "verified reference values" : food.quality === "provisional" ? "provisional values" : "disputed values"}
        {food.legacyId ? ` · id ${food.legacyId}` : ""}
      </p>

      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {food.status === "provisional" ? (
          <>
            <button type="button" onClick={confirm} disabled={busy != null} className="btn-primary h-11 flex-1 px-4">
              <Check className="size-4" aria-hidden /> {busy === "confirm" ? "Confirming…" : "Confirm values"}
            </button>
            <button type="button" onClick={onEdit} className="btn-ghost h-11">
              <Pencil className="size-4" aria-hidden /> Edit
            </button>
          </>
        ) : (
          <button type="button" onClick={addToMeal} disabled={!amounts} className="btn-primary h-11 flex-1 px-4">
            <Plus className="size-4" aria-hidden /> Add to meal
          </button>
        )}
        {food.owner === "mine" && food.status !== "provisional" && (
          <>
            <button type="button" onClick={onEdit} aria-label="Edit food" className="btn-ghost h-11 px-3">
              <Pencil className="size-4" aria-hidden />
            </button>
            <button type="button" onClick={remove} disabled={busy != null} aria-label="Remove food" className="btn-ghost h-11 px-3 text-white/60">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Search the food database (reference foods and your own), pick the state and portion, see exact values,
 * and add it to the day. Phrases the database doesn't know can be estimated by AI and kept as yours after you confirm.
 */
export function FoodSearch({ date }: { date: LocalDate }) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<{ key: string; foods: FoodRecord[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<FoodRecord | null>(null);
  const [mode, setMode] = useState<"browse" | "add" | "edit">("browse");
  const [pending, setPending] = useState<FoodRecord[]>([]);
  const [logged, setLogged] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [askedConsent, setAskedConsent] = useState(false);
  const needsConsent = useAiConsentNeeded();

  useEffect(() => {
    let alive = true;
    listMyFoods()
      .then((r) => alive && setPending(r.foods.filter((f) => f.status === "provisional")))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      searchFoods(q, controller.signal)
        .then((r) => {
          setResults(r);
          setError(null);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : "Search failed.");
        })
        .finally(() => !controller.signal.aborted && setSearching(false));
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const query = text.trim();
  const visible = query.length >= 2 ? results : null;
  const nothing = visible != null && visible.foods.length === 0 && !searching;

  function replaceFood(food: FoodRecord) {
    setSelected(food);
    setResults((r) => (r ? { ...r, foods: r.foods.some((f) => f.id === food.id) ? r.foods.map((f) => (f.id === food.id ? food : f)) : [food, ...r.foods] } : r));
    setPending((p) => (food.status === "provisional" ? (p.some((f) => f.id === food.id) ? p.map((f) => (f.id === food.id ? food : f)) : [food, ...p]) : p.filter((f) => f.id !== food.id)));
    setMode("browse");
  }

  function removeFood(id: string) {
    setSelected(null);
    setResults((r) => (r ? { ...r, foods: r.foods.filter((f) => f.id !== id) } : r));
    setPending((p) => p.filter((f) => f.id !== id));
  }

  async function estimateWithAi() {
    if (needsConsent) {
      setAskedConsent(true);
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const { ai, results: answers } = await resolvePhrase(query);
      const answer = answers[0];
      if (answer?.record) {
        replaceFood(answer.record);
      } else if (answer?.status === "not_food") {
        setError(`"${query}" doesn't look like something to eat or drink.`);
      } else if (!ai) {
        setError("AI estimates aren't available right now. You can add the food yourself.");
      } else {
        setError("No estimate came back. You can add the food yourself.");
      }
    } catch (err) {
      if (err instanceof Error && "code" in err && (err as { code?: string }).code === "ai_consent_required") {
        markAiConsentNeeded();
        setAskedConsent(true);
      } else setError(err instanceof Error ? err.message : "The estimate didn't come back.");
    } finally {
      setAiBusy(false);
    }
  }

  if (mode === "add" || (mode === "edit" && selected)) {
    return <FoodForm food={mode === "edit" ? selected : null} initialName={mode === "add" ? query : ""} onSaved={replaceFood} onCancel={() => setMode("browse")} />;
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Find a food</h2>
        <button type="button" onClick={() => setMode("add")} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#CDCBCA]">
          <Plus className="size-3.5" aria-hidden /> Add your own
        </button>
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" aria-hidden />
        <input
          className="field pl-9 text-[16px]"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setLogged(null);
          }}
          placeholder="idli, chawal, paneer…"
          maxLength={160}
          aria-label="Search foods"
          autoComplete="off"
        />
      </label>

      {pending.length > 0 && !query && (
        <div className="grid min-w-0 gap-2">
          <p className="text-[12px] font-semibold text-amber-200">Waiting for your confirmation ({pending.length})</p>
          {pending.map((food) => (
            <FoodRow key={food.id} food={food} selected={selected?.id === food.id} onSelect={() => setSelected(food)} />
          ))}
        </div>
      )}

      {visible && visible.foods.length > 0 && (
        <div className="grid min-w-0 gap-2" aria-busy={searching}>
          {visible.foods.map((food) => (
            <FoodRow key={food.id} food={food} selected={selected?.id === food.id} onSelect={() => setSelected(food)} />
          ))}
        </div>
      )}

      {nothing && (
        <div className="grid min-w-0 gap-2 rounded-card border border-dashed border-[#CDCBCA]/25 p-3 text-[13px] text-white/70">
          <p>
            Nothing in the food database for <span className="text-white">“{query}”</span>.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode("add")} className="btn-ghost h-10 px-3 text-[13px]">
              <Plus className="size-4" aria-hidden /> Add it yourself
            </button>
            <button type="button" onClick={estimateWithAi} disabled={aiBusy} className="btn-ghost h-10 px-3 text-[13px]">
              <Sparkles className="size-4 text-[#D41514]" aria-hidden /> {aiBusy ? "Estimating…" : "Estimate with AI"}
            </button>
          </div>
          <p className="text-[11px] text-white/45">An AI estimate is kept as your own food and marked “to confirm” until you check the numbers.</p>
        </div>
      )}

      {askedConsent && needsConsent && <AiConsentCard />}
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      {logged && <p className="text-sm leading-snug text-[#CDCBCA]">Added {logged}.</p>}

      {selected && (
        <FoodDetail
          key={selected.id + selected.updatedAt}
          food={selected}
          date={date}
          onLogged={(summary) => setLogged(summary)}
          onEdit={() => setMode("edit")}
          onChanged={replaceFood}
          onRemoved={() => removeFood(selected.id)}
        />
      )}
    </div>
  );
}
