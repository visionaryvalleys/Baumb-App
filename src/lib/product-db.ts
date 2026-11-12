import type { DecimalString } from "@/calculations/decimal";
import type { NutrientValues } from "@/calculations/nutrition-math";
import type { GtinType, LabelBasis, LabelMath, LabelServing, PackageUnit, ProductWarning } from "@/calculations/product-math";

/** A packaged product as the app sees it. One record is one brand, name, variant and market; a new formula is a new label. */

export interface ProductInput {
  /** The person has compared every number with the pack. Nothing is stored without this. */
  confirmed: boolean;
  brand: string;
  productName: string;
  variant?: string | null;
  category?: string | null;
  marketCountry?: string | null;
  packageQuantity?: DecimalString | null;
  packageUnit?: PackageUnit | null;
  /** Empty when the pack has no barcode. Never invented. */
  gtin?: string | null;
  servingQuantity: DecimalString;
  servingUnit: LabelServing["unit"];
  servingGrams?: DecimalString | null;
  servingsPerPack?: DecimalString | null;
  basis: LabelBasis;
  /** Printed amounts. Leave a nutrient out when the panel doesn't state it. */
  declared: NutrientValues;
  ingredientList?: string | null;
  allergenStatement?: string | null;
}

/** What a label photo suggests. Every field is editable and unsaved. */
export interface LabelProposal {
  brand: string;
  productName: string;
  variant: string | null;
  gtin: string | null;
  packageQuantity: DecimalString | null;
  packageUnit: PackageUnit | null;
  servingQuantity: DecimalString | null;
  servingUnit: LabelServing["unit"] | null;
  servingGrams: DecimalString | null;
  servingsPerPack: DecimalString | null;
  basis: LabelBasis | null;
  declared: NutrientValues;
  ingredientList: string | null;
  allergenStatement: string | null;
  /** Nutrients or fields the photo did not show clearly. */
  unreadable: string[];
}

export interface ProductLabel {
  id: string;
  version: number;
  serving: LabelServing;
  basis: LabelBasis;
  declared: NutrientValues;
  ingredientList: string | null;
  allergenStatement: string | null;
  verificationStatus: "unverified" | "user_confirmed" | "reviewed";
  capturedAt: string;
  per100: LabelMath["per100"];
  per100Basis: LabelMath["per100Basis"];
  perServing: LabelMath["perServing"];
  warnings: ProductWarning[];
}

export interface ProductRecord {
  id: string;
  brand: string;
  productName: string;
  variant: string | null;
  category: string | null;
  marketCountry: string;
  packageQuantity: DecimalString | null;
  packageUnit: PackageUnit | null;
  status: "active" | "discontinued" | "review";
  barcodes: { gtin: string; barcodeType: GtinType; verified: boolean }[];
  label: ProductLabel;
  createdAt: string;
  updatedAt: string;
}
