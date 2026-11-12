"use client";

import { type FormEvent, useState } from "react";
import { Plus, X } from "lucide-react";
import { NUTRIENTS, type NutrientCode, type NutrientValues, checkEnergyConsistency, checkPhysicalBounds } from "@/calculations/nutrition-math";
import { FOOD_STATES, FOOD_STATE_LABELS, type FoodInput, type FoodRecord, type FoodState, MAX_FOOD_PORTIONS } from "@/lib/food-db";
import { createFood, updateFood } from "@/lib/food-api";

interface Draft {
  name: string;
  group: string;
  state: FoodState;
  basis: "per_100_g" | "per_100_ml";
  per100: Record<NutrientCode, string>;
  portions: { label: string; grams: string }[];
  aliases: string;
}

const OPTIONAL: NutrientCode[] = ["sodium_mg", "saturated_fat_g", "sugars_g"];

function blankPer100(): Record<NutrientCode, string> {
  return Object.fromEntries(NUTRIENTS.map((n) => [n.code, ""])) as Record<NutrientCode, string>;
}

function draftFrom(food: FoodRecord | null, initialName: string): Draft {
  if (!food) return { name: initialName, group: "", state: "as_served", basis: "per_100_g", per100: blankPer100(), portions: [{ label: "", grams: "" }], aliases: "" };
  const per100 = blankPer100();
  for (const code of Object.keys(per100) as NutrientCode[]) per100[code] = food.per100[code] ?? "";
  return {
    name: food.name,
    group: food.group ?? "",
    state: food.state,
    basis: food.basis,
    per100,
    portions: food.portions.length ? food.portions.map((p) => ({ label: p.label, grams: p.grams })) : [{ label: "", grams: "" }],
    aliases: food.aliases.filter((a) => a.toLowerCase() !== food.name.toLowerCase()).join(", "),
  };
}

function toInput(d: Draft): FoodInput {
  const per100: NutrientValues = {};
  for (const [code, value] of Object.entries(d.per100) as [NutrientCode, string][]) if (value.trim() !== "") per100[code] = value.trim();
  return {
    name: d.name.trim(),
    group: d.group.trim() || null,
    state: d.state,
    basis: d.basis,
    per100,
    portions: d.portions.filter((p) => p.label.trim() && p.grams.trim()).map((p) => ({ label: p.label.trim(), grams: p.grams.trim() })),
    aliases: d.aliases
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean),
  };
}

/** A check the person sees before saving, with the same rules the server applies. */
function localProblem(input: FoodInput): string | null {
  if (!input.name) return "Give the food a name.";
  for (const n of NUTRIENTS) {
    if (!n.required) continue;
    const value = input.per100[n.code];
    if (value == null) return `Enter ${n.name.toLowerCase()} per 100 ${input.basis === "per_100_ml" ? "ml" : "g"}. Use 0 only if it is really zero.`;
    if (!/^\d*\.?\d+$/.test(value)) return `${n.name} must be a number.`;
  }
  for (const code of OPTIONAL) {
    const value = input.per100[code];
    if (value != null && !/^\d*\.?\d+$/.test(value)) return `${code.replace(/_/g, " ")} must be a number.`;
  }
  const bounds = checkPhysicalBounds(input.per100);
  if (bounds) return `These values can't be right: ${bounds}.`;
  const energy = checkEnergyConsistency(input.per100);
  if (!energy.ok) return `Check the numbers: ${energy.reason}. Energy should be about 4 × protein + 4 × carbs + 9 × fat + 2 × fibre.`;
  return null;
}

/**
 * Add a private food, or edit one of your own. Values are per 100 g (or 100 ml). Blank optional nutrients are
 * saved as "not known", never as zero. Saving an AI proposal through this form also confirms it.
 */
export function FoodForm({ food = null, initialName = "", onSaved, onCancel }: { food?: FoodRecord | null; initialName?: string; onSaved: (food: FoodRecord) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(food, initialName));
  const [showOptional, setShowOptional] = useState(() => OPTIONAL.some((code) => food?.per100[code] != null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unit = draft.basis === "per_100_ml" ? "ml" : "g";

  const setField = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setNutrient = (code: NutrientCode, value: string) => setDraft((d) => ({ ...d, per100: { ...d.per100, [code]: value } }));
  const setPortion = (index: number, patch: Partial<{ label: string; grams: string }>) => setDraft((d) => ({ ...d, portions: d.portions.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = toInput(draft);
    const problem = localProblem(input);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = food ? await updateFood(food.id, input) : await createFood(input);
      onSaved(saved.food);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The food could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold">{food ? (food.status === "provisional" ? "Check and confirm this food" : "Edit your food") : "Add your own food"}</h3>
          <p className="mt-0.5 text-[12px] leading-snug text-white/55">Only you see this food. Type the values per 100 {unit} from the label or recipe. Leave a value blank if you don&apos;t know it.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Close" className="grid size-9 shrink-0 place-items-center text-white/50">
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <label className="grid gap-1 text-[12px] text-white/60">
        Name
        <input className="field text-[16px]" value={draft.name} onChange={(e) => setField("name", e.target.value)} maxLength={160} placeholder="Ragi mudde" required />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          State
          <select className="field text-[16px]" value={draft.state} onChange={(e) => setField("state", e.target.value as FoodState)}>
            {FOOD_STATES.map((state) => (
              <option key={state} value={state}>
                {FOOD_STATE_LABELS[state]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Values are per
          <select className="field text-[16px]" value={draft.basis} onChange={(e) => setField("basis", e.target.value as Draft["basis"])}>
            <option value="per_100_g">100 g</option>
            <option value="per_100_ml">100 ml</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
        {NUTRIENTS.filter((n) => n.required).map((n) => (
          <label key={n.code} className="grid min-w-0 gap-1 text-[12px] text-white/60">
            <span className="truncate">
              {n.name} ({n.unit})
            </span>
            <input className="field px-2 text-[16px] tabular-nums" inputMode="decimal" value={draft.per100[n.code]} onChange={(e) => setNutrient(n.code, e.target.value)} placeholder="0" aria-label={`${n.name} per 100 ${unit}`} />
          </label>
        ))}
      </div>

      <button type="button" onClick={() => setShowOptional((v) => !v)} className="justify-self-start text-[12px] font-semibold text-[#CDCBCA]">
        {showOptional ? "Hide" : "Add"} sodium, saturated fat, sugars
      </button>
      {showOptional && (
        <div className="grid grid-cols-3 gap-2">
          {OPTIONAL.map((code) => {
            const n = NUTRIENTS.find((x) => x.code === code)!;
            return (
              <label key={code} className="grid min-w-0 gap-1 text-[12px] text-white/60">
                <span className="truncate">
                  {n.name} ({n.unit})
                </span>
                <input className="field px-2 text-[16px] tabular-nums" inputMode="decimal" value={draft.per100[code]} onChange={(e) => setNutrient(code, e.target.value)} placeholder="not known" aria-label={`${n.name} per 100 ${unit}`} />
              </label>
            );
          })}
        </div>
      )}

      <div className="grid gap-2">
        <p className="text-[12px] text-white/60">Household portions (optional): what one portion is called and how much it weighs.</p>
        {draft.portions.map((portion, index) => (
          <div key={index} className="flex min-w-0 items-center gap-2">
            <input className="field min-w-0 flex-1 text-[16px]" value={portion.label} onChange={(e) => setPortion(index, { label: e.target.value })} placeholder={index === 0 ? "1 katori" : "1 piece"} maxLength={60} aria-label={`Portion ${index + 1} name`} />
            <input className="field w-24 shrink-0 px-2 text-[16px] tabular-nums" inputMode="decimal" value={portion.grams} onChange={(e) => setPortion(index, { grams: e.target.value })} placeholder="grams" aria-label={`Portion ${index + 1} grams`} />
            {draft.portions.length > 1 && (
              <button type="button" onClick={() => setField("portions", draft.portions.filter((_, i) => i !== index))} aria-label="Remove portion" className="grid size-9 shrink-0 place-items-center text-white/45">
                <X className="size-4" aria-hidden />
              </button>
            )}
          </div>
        ))}
        {draft.portions.length < MAX_FOOD_PORTIONS && (
          <button type="button" onClick={() => setField("portions", [...draft.portions, { label: "", grams: "" }])} className="inline-flex items-center gap-1 justify-self-start text-[12px] font-semibold text-[#CDCBCA]">
            <Plus className="size-3.5" aria-hidden /> Another portion
          </button>
        )}
      </div>

      <label className="grid gap-1 text-[12px] text-white/60">
        Other names you might type (comma separated)
        <input className="field text-[16px]" value={draft.aliases} onChange={(e) => setField("aliases", e.target.value)} placeholder="ragi ball, mudde" />
      </label>

      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary h-11 flex-1 px-4" disabled={busy}>
          {busy ? "Saving…" : food?.status === "provisional" ? "Confirm and save" : "Save food"}
        </button>
        <button type="button" className="btn-ghost h-11" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
