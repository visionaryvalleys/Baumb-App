import { Decimal, type DecimalString } from "./decimal";
import { NUTRIENT_BY_CODE, NUTRIENT_CODES, type NutrientAmounts, type NutrientCode, type NutrientValues, type ReferenceBasis, amountsFor, checkEnergyConsistency, checkPhysicalBounds } from "./nutrition-math";

/**
 * Packaged products. Barcodes are checked, not trusted for identity. Label numbers stay on the basis they were
 * printed in; per 100 g is derived from them. A piece or scoop has no weight unless the label states one.
 */

export type GtinType = "GTIN-8" | "GTIN-12" | "GTIN-13" | "GTIN-14";
export type LabelBasis = "per_100_g" | "per_100_ml" | "per_serving";
export type ServingUnit = "g" | "ml" | "piece";
export type PackageUnit = "g" | "ml" | "count";

const GTIN_TYPE: Record<number, GtinType> = { 8: "GTIN-8", 12: "GTIN-12", 13: "GTIN-13", 14: "GTIN-14" };

export class ProductInputError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/** GS1 check digit: from the right, weights alternate 3, 1, 3, 1. */
export function gtinCheckDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const weight = (body.length - i) % 2 === 1 ? 3 : 1;
    sum += Number(body[i]) * weight;
  }
  return String((10 - (sum % 10)) % 10);
}

/** Digits only, leading zeros kept. Null when the length or the check digit is wrong. */
export function parseGtin(raw: string): { gtin: string; barcodeType: GtinType } | null {
  const gtin = raw.replace(/[\s-]/g, "");
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(gtin)) return null;
  const body = gtin.slice(0, -1);
  if (gtinCheckDigit(body) !== gtin.slice(-1)) return null;
  return { gtin, barcodeType: GTIN_TYPE[gtin.length] };
}

export interface LabelServing {
  quantity: DecimalString;
  unit: ServingUnit;
  /** Set only when the label prints the gram weight of one piece or scoop. */
  grams: DecimalString | null;
}

export interface LabelDeclaration {
  basis: LabelBasis;
  serving: LabelServing;
  /** Printed amounts. A nutrient the panel does not state is absent, not 0. */
  declared: NutrientValues;
}

export interface ProductWarning {
  code: "piece_weight_unknown" | "basis_serving_mismatch" | "energy_label_rounding";
  message: string;
}

export interface LabelMath {
  per100: NutrientValues | null;
  per100Basis: ReferenceBasis | null;
  /** Null when a per-100 label's serving unit can't be weighed (a scoop with no gram weight, or ml against grams). */
  perServing: NutrientAmounts | null;
  warnings: ProductWarning[];
}

function positive(value: DecimalString, what: string): Decimal {
  const parsed = Decimal.parse(value);
  if (!parsed || parsed.compare(0) <= 0) throw new ProductInputError(`${what} must be above zero.`);
  return parsed;
}

function amountsFrom(values: NutrientValues): NutrientAmounts {
  const out: NutrientAmounts["values"] = {};
  const incomplete: NutrientCode[] = [];
  for (const code of NUTRIENT_CODES) {
    const value = values[code];
    if (value == null) {
      if (NUTRIENT_BY_CODE[code].required) incomplete.push(code);
      continue;
    }
    out[code] = Decimal.from(value).toString();
  }
  return { values: out, incomplete };
}

function per100From(values: NutrientValues, amount: Decimal): NutrientValues {
  const out: NutrientValues = {};
  for (const code of NUTRIENT_CODES) {
    const value = values[code];
    if (value == null) continue;
    out[code] = Decimal.from(value).mul(Decimal.HUNDRED).div(amount).toString();
  }
  return out;
}

function servingBounds(values: NutrientValues): string | null {
  if (values.sugars_g != null && values.carbohydrate_g != null && Decimal.from(values.sugars_g).compare(Decimal.from(values.carbohydrate_g).add("0.5")) > 0) return "sugars exceed carbohydrate";
  if (values.saturated_fat_g != null && values.fat_g != null && Decimal.from(values.saturated_fat_g).compare(Decimal.from(values.fat_g).add("0.5")) > 0) return "saturated fat exceeds fat";
  return null;
}

/**
 * Turns one confirmed label into per-100 and per-serving amounts.
 * Per 100 g is `printed / serving × 100` when the label is per serving of a known weight.
 * Millilitres are never converted to grams: that needs a density the label does not give.
 */
export function labelNutrition(input: LabelDeclaration): LabelMath {
  const serving = positive(input.serving.quantity, "Serving size");
  const pieceGrams = input.serving.grams == null || input.serving.grams === "" ? null : positive(input.serving.grams, "Piece weight");
  const warnings: ProductWarning[] = [];
  const declared = input.declared;

  let per100: NutrientValues | null = null;
  let per100Basis: ReferenceBasis | null = null;
  let perServing: NutrientAmounts | null = null;

  if (input.basis === "per_100_g" || input.basis === "per_100_ml") {
    per100 = declared;
    per100Basis = input.basis;
    const same = (input.basis === "per_100_g" && input.serving.unit === "g") || (input.basis === "per_100_ml" && input.serving.unit === "ml");
    if (same) perServing = amountsFor(declared, serving.toString());
    else if (input.serving.unit === "piece" && pieceGrams && input.basis === "per_100_g") perServing = amountsFor(declared, pieceGrams.toString());
    else if (input.serving.unit === "piece" && !pieceGrams) warnings.push({ code: "piece_weight_unknown", message: "The label doesn't give the weight of one piece, so a serving can't be weighed. Log it as one serving of the printed serving, or enter grams." });
    else warnings.push({ code: "basis_serving_mismatch", message: "The serving unit doesn't match the label's per-100 basis, and there is no density to convert millilitres to grams." });
  } else {
    perServing = amountsFrom(declared);
    if (input.serving.unit === "g") {
      per100 = per100From(declared, serving);
      per100Basis = "per_100_g";
    } else if (input.serving.unit === "ml") {
      per100 = per100From(declared, serving);
      per100Basis = "per_100_ml";
    } else if (pieceGrams) {
      per100 = per100From(declared, pieceGrams);
      per100Basis = "per_100_g";
    } else {
      warnings.push({ code: "piece_weight_unknown", message: "This serving is a piece or scoop and the label doesn't state its weight. It is logged as a serving, never as an assumed number of grams." });
    }
  }

  const bounds = per100 && per100Basis === "per_100_g" ? checkPhysicalBounds(per100) : servingBounds(declared);
  if (bounds) throw new ProductInputError(`These label numbers can't be right: ${bounds}.`);
  const energy = checkEnergyConsistency(declared);
  if (!energy.ok) warnings.push({ code: "energy_label_rounding", message: `The printed energy ${energy.reason}. Label energy is often rounded; keep the printed number if it matches the pack.` });

  return { per100, per100Basis, perServing, warnings };
}

function times(amounts: NutrientAmounts, factor: Decimal): NutrientAmounts {
  const values: NutrientAmounts["values"] = {};
  for (const code of NUTRIENT_CODES) {
    const value = amounts.values[code];
    if (value != null) values[code] = Decimal.from(value).mul(factor).toString();
  }
  return { values, incomplete: amounts.incomplete };
}

/** Nutrition for what was eaten. `serving` multiplies the printed serving; grams and ml use the matching per-100 basis. */
export function productPortion(label: LabelMath, quantity: DecimalString, unit: "serving" | "g" | "ml"): NutrientAmounts {
  const amount = positive(quantity, "Quantity");
  if (unit === "serving") {
    if (!label.perServing) throw new ProductInputError("This label has no serving to multiply. Enter a weight instead.");
    return times(label.perServing, amount);
  }
  if (!label.per100 || label.per100Basis !== (unit === "g" ? "per_100_g" : "per_100_ml")) {
    throw new ProductInputError(unit === "g" ? "Grams need a per-100 g label, or a piece whose gram weight is printed. Millilitres aren't converted without a density." : "Millilitres need a per-100 ml label. Grams aren't converted without a density.");
  }
  return amountsFor(label.per100, amount.toString());
}
