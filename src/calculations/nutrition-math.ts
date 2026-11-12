import { Decimal, type DecimalString } from "./decimal";

/**
 * The shared nutrition calculator. Foods, recipes and products all scale, convert and add up through these
 * functions, so one rule set decides every number the person sees. Nothing here rounds except `displayValue`.
 *
 * A missing nutrient is `null`, never 0. Adding a `null` to a total makes the total incomplete and the caller is
 * told which nutrients are incomplete, so the screen can say "fibre not known" instead of "0 g fibre".
 */

/** The nutrients Ostin stores. Codes are the primary key in `nutrition.nutrients`. */
export const NUTRIENT_CODES = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sodium_mg", "saturated_fat_g", "sugars_g", "alcohol_g"] as const;
export type NutrientCode = (typeof NUTRIENT_CODES)[number];

/** The five the app has always tracked. Every stored food must have these; the rest are optional. */
export const CORE_NUTRIENTS = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g"] as const satisfies readonly NutrientCode[];

export interface NutrientDefinition {
  code: NutrientCode;
  name: string;
  unit: "kcal" | "g" | "mg";
  /** Decimal places shown to the person. Storage keeps full precision. */
  displayPlaces: number;
  required: boolean;
}

export const NUTRIENTS: readonly NutrientDefinition[] = [
  { code: "energy_kcal", name: "Energy", unit: "kcal", displayPlaces: 0, required: true },
  { code: "protein_g", name: "Protein", unit: "g", displayPlaces: 1, required: true },
  { code: "carbohydrate_g", name: "Carbohydrate", unit: "g", displayPlaces: 1, required: true },
  { code: "fat_g", name: "Fat", unit: "g", displayPlaces: 1, required: true },
  { code: "fibre_g", name: "Fibre", unit: "g", displayPlaces: 1, required: true },
  { code: "sodium_mg", name: "Sodium", unit: "mg", displayPlaces: 0, required: false },
  { code: "saturated_fat_g", name: "Saturated fat", unit: "g", displayPlaces: 1, required: false },
  { code: "sugars_g", name: "Sugars", unit: "g", displayPlaces: 1, required: false },
  { code: "alcohol_g", name: "Alcohol", unit: "g", displayPlaces: 1, required: false },
];

export const NUTRIENT_BY_CODE: Readonly<Record<NutrientCode, NutrientDefinition>> = Object.fromEntries(NUTRIENTS.map((n) => [n.code, n])) as Record<NutrientCode, NutrientDefinition>;

export function isNutrientCode(value: unknown): value is NutrientCode {
  return typeof value === "string" && (NUTRIENT_CODES as readonly string[]).includes(value);
}

/** Per-100 values keyed by nutrient. Missing nutrients are absent or null. */
export type NutrientValues = Partial<Record<NutrientCode, DecimalString | null>>;

/** Exact amounts for a quantity of food, with the list of nutrients that could not be computed. */
export interface NutrientAmounts {
  values: Partial<Record<NutrientCode, DecimalString>>;
  /** Nutrients that are missing for at least one input. Empty means every value is complete. */
  incomplete: NutrientCode[];
}

/** How the per-100 values are expressed. Millilitre foods convert to grams through their density. */
export type ReferenceBasis = "per_100_g" | "per_100_ml";

/** Scales a per-100 value to `amount` of the same basis (grams for per_100_g, millilitres for per_100_ml). */
export function scalePer100(valuePer100: DecimalString | Decimal, amount: DecimalString | Decimal): DecimalString {
  return Decimal.from(valuePer100).mul(amount).div(Decimal.HUNDRED).toString();
}

/** The reverse: a value measured for `amount` expressed per 100. Used when a label or recipe gives a serving total. */
export function toPer100(valueForAmount: DecimalString | Decimal, amount: DecimalString | Decimal): DecimalString {
  const basis = Decimal.from(amount);
  if (basis.compare(0) <= 0) throw new RangeError("amount must be positive");
  return Decimal.from(valueForAmount).mul(Decimal.HUNDRED).div(basis).toString();
}

/** Grams for `quantity` of a portion that weighs `portionGrams`. */
export function portionGrams(quantity: DecimalString | Decimal, portionGrams: DecimalString | Decimal): DecimalString {
  return Decimal.from(quantity).mul(portionGrams).toString();
}

/** Millilitres to grams through density (g/ml). Water is 1; milk about 1.03; oil about 0.92. */
export function millilitresToGrams(millilitres: DecimalString | Decimal, densityGPerMl: DecimalString | Decimal): DecimalString {
  return Decimal.from(millilitres).mul(densityGPerMl).toString();
}

/** Every stored nutrient of one food scaled to `amount`. Missing nutrients are reported, not zeroed. */
export function amountsFor(per100: NutrientValues, amount: DecimalString | Decimal): NutrientAmounts {
  const values: Partial<Record<NutrientCode, DecimalString>> = {};
  const incomplete: NutrientCode[] = [];
  for (const code of NUTRIENT_CODES) {
    const value = per100[code];
    if (value == null) {
      if (NUTRIENT_BY_CODE[code].required) incomplete.push(code);
      continue;
    }
    values[code] = scalePer100(value, amount);
  }
  return { values, incomplete };
}

/**
 * Adds several amounts. A nutrient is incomplete in the total if any input lacks it or already marked it incomplete;
 * the partial sum is still returned so the person sees "at least this much".
 */
export function sumAmounts(parts: readonly NutrientAmounts[]): NutrientAmounts {
  const totals: Partial<Record<NutrientCode, Decimal>> = {};
  const incomplete = new Set<NutrientCode>();
  for (const part of parts) {
    for (const code of part.incomplete) incomplete.add(code);
    for (const code of NUTRIENT_CODES) {
      const value = part.values[code];
      if (value == null) {
        // Optional nutrients that one part lacks make the total unknown for that nutrient, but only when some other
        // part reported it; otherwise the nutrient simply isn't tracked for this meal.
        if (parts.some((p) => p.values[code] != null)) incomplete.add(code);
        continue;
      }
      totals[code] = (totals[code] ?? Decimal.ZERO).add(value);
    }
  }
  const values: Partial<Record<NutrientCode, DecimalString>> = {};
  for (const code of NUTRIENT_CODES) {
    const total = totals[code];
    if (total) values[code] = total.toString();
  }
  return { values, incomplete: NUTRIENT_CODES.filter((code) => incomplete.has(code)) };
}

/** Rounds one value the way the screen shows it. Only call this at the edge; never store the result. */
export function displayValue(code: NutrientCode, value: DecimalString | Decimal | null | undefined): string | null {
  if (value == null) return null;
  return Decimal.from(value).toFixed(NUTRIENT_BY_CODE[code].displayPlaces);
}

/** Energy implied by the macronutrients: Atwater 4/4/9, fibre 2 kcal/g (IFCT 2017), alcohol 7 kcal/g. */
export function impliedEnergyKcal(per100: NutrientValues): DecimalString | null {
  const protein = per100.protein_g;
  const carbs = per100.carbohydrate_g;
  const fat = per100.fat_g;
  if (protein == null || carbs == null || fat == null) return null;
  let kcal = Decimal.from(protein).mul(4).add(Decimal.from(carbs).mul(4)).add(Decimal.from(fat).mul(9));
  if (per100.fibre_g != null) kcal = kcal.add(Decimal.from(per100.fibre_g).mul(2));
  if (per100.alcohol_g != null) kcal = kcal.add(Decimal.from(per100.alcohol_g).mul(7));
  return kcal.toString();
}

export type EnergyCheck = { ok: true; impliedKcal: DecimalString | null } | { ok: false; impliedKcal: DecimalString; reason: string };

/**
 * Flags per-100 values that cannot be physically right: negative numbers, more than 100 g of nutrients in 100 g,
 * or an energy figure that disagrees with the macros by more than `tolerance` (fraction) or 15 kcal.
 */
export function checkEnergyConsistency(per100: NutrientValues, tolerance: DecimalString = "0.15"): EnergyCheck {
  const implied = impliedEnergyKcal(per100);
  const stated = per100.energy_kcal;
  if (implied == null || stated == null) return { ok: true, impliedKcal: implied };
  const difference = Decimal.from(stated).sub(implied);
  const magnitude = difference.isNegative() ? difference.mul(-1) : difference;
  const larger = Decimal.from(stated).compare(implied) >= 0 ? Decimal.from(stated) : Decimal.from(implied);
  const allowedByShare = larger.mul(tolerance);
  const allowed = allowedByShare.compare(15) > 0 ? allowedByShare : Decimal.from(15);
  if (magnitude.compare(allowed) > 0) {
    return { ok: false, impliedKcal: implied, reason: `energy ${Decimal.from(stated).toFixed(0)} kcal does not match the macros (${Decimal.from(implied).toFixed(0)} kcal)` };
  }
  return { ok: true, impliedKcal: implied };
}

export function checkPhysicalBounds(per100: NutrientValues): string | null {
  for (const code of NUTRIENT_CODES) {
    const value = per100[code];
    if (value == null) continue;
    const parsed = Decimal.parse(value);
    if (!parsed) return `${NUTRIENT_BY_CODE[code].name} is not a number`;
    if (parsed.isNegative()) return `${NUTRIENT_BY_CODE[code].name} cannot be negative`;
  }
  const grams = (["protein_g", "carbohydrate_g", "fat_g", "fibre_g", "alcohol_g"] as const)
    .map((code) => per100[code])
    .filter((v): v is DecimalString => v != null)
    .reduce((sum, v) => sum.add(v), Decimal.ZERO);
  if (grams.compare(101) > 0) return "nutrients add up to more than 100 g per 100 g";
  if (per100.energy_kcal != null && Decimal.from(per100.energy_kcal).compare(902) > 0) return "more energy than pure fat";
  for (const code of ["protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sugars_g", "saturated_fat_g"] as const) {
    const value = per100[code];
    if (value != null && Decimal.from(value).compare(100) > 0) return `${NUTRIENT_BY_CODE[code].name} above 100 g per 100 g`;
  }
  if (per100.sugars_g != null && per100.carbohydrate_g != null && Decimal.from(per100.sugars_g).compare(Decimal.from(per100.carbohydrate_g).add("0.5")) > 0) return "sugars exceed carbohydrate";
  if (per100.saturated_fat_g != null && per100.fat_g != null && Decimal.from(per100.saturated_fat_g).compare(Decimal.from(per100.fat_g).add("0.5")) > 0) return "saturated fat exceeds fat";
  return null;
}
