import "server-only";
import { randomUUID } from "node:crypto";
import { Decimal } from "@/calculations/decimal";
import { NUTRIENT_BY_CODE, NUTRIENT_CODES, type NutrientCode, type NutrientValues } from "@/calculations/nutrition-math";
import { type GtinType, type LabelBasis, type LabelServing, type PackageUnit, ProductInputError, labelNutrition, parseGtin } from "@/calculations/product-math";
import type { ProductInput, ProductLabel, ProductRecord } from "@/lib/product-db";
import { isUniqueViolation, query } from "../db";
import { HttpError } from "../http";
import { ensureReferenceFoods } from "./seed";

/**
 * Engine Three: branded packs, private to the person who entered them. A barcode is a lookup key with a check
 * digit, not proof of the formula. The numbers stored are the ones they confirmed; a later formula is a new label.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASES: readonly LabelBasis[] = ["per_100_g", "per_100_ml", "per_serving"];
const SERVING_UNITS: readonly LabelServing["unit"][] = ["g", "ml", "piece"];
const PACKAGE_UNITS: readonly PackageUnit[] = ["g", "ml", "count"];
const REQUIRED: readonly NutrientCode[] = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g"];
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export interface CleanLabel {
  serving: LabelServing;
  servingsPerPack: string | null;
  basis: LabelBasis;
  declared: NutrientValues;
  ingredientList: string | null;
  allergenStatement: string | null;
}

export interface CleanProduct extends CleanLabel {
  brand: string;
  brandKey: string;
  productName: string;
  variant: string | null;
  category: string | null;
  marketCountry: string;
  packageQuantity: string | null;
  packageUnit: PackageUnit | null;
  gtin: { gtin: string; barcodeType: GtinType } | null;
}

function decimalOrNull(value: unknown, what: string): string | null {
  if (value == null || value === "") return null;
  const parsed = Decimal.parse(typeof value === "number" ? value : String(value).trim());
  if (!parsed) throw new HttpError(400, `${what} is not a number.`);
  if (parsed.isNegative()) throw new HttpError(400, `${what} cannot be negative.`);
  return parsed.toString();
}

function declaredOf(raw: unknown): NutrientValues {
  const source = (raw ?? {}) as NutrientValues;
  const declared: NutrientValues = {};
  for (const code of NUTRIENT_CODES) {
    const value = decimalOrNull(source[code], NUTRIENT_BY_CODE[code].name);
    if (value != null) declared[code] = value;
  }
  for (const code of REQUIRED) {
    if (declared[code] == null) throw new HttpError(400, `${NUTRIENT_BY_CODE[code].name} is on every label we can log. Fibre can be left blank when the pack doesn't state it.`);
  }
  return declared;
}

/** The label half of a product. Identity (brand, variant, barcode) is not part of a new formula. */
export function cleanLabel(raw: unknown): CleanLabel {
  const d = (raw ?? {}) as Partial<ProductInput>;
  if (d.confirmed !== true) throw new HttpError(400, "Check every number against the pack, then confirm, before saving.");
  const basis = d.basis as LabelBasis | undefined;
  if (!basis || !BASES.includes(basis)) throw new HttpError(400, "Say whether the numbers are per 100 g, per 100 ml or per serving.");
  const servingUnit = d.servingUnit as LabelServing["unit"] | undefined;
  if (!servingUnit || !SERVING_UNITS.includes(servingUnit)) throw new HttpError(400, "Serving unit must be g, ml or a piece.");
  const quantity = decimalOrNull(d.servingQuantity, "Serving size");
  if (!quantity || Decimal.from(quantity).compare(0) <= 0) throw new HttpError(400, "Serving size must be above zero.");
  const grams = decimalOrNull(d.servingGrams, "Piece weight");
  if (grams != null && Decimal.from(grams).compare(0) <= 0) throw new HttpError(400, "Piece weight must be above zero.");
  const perPack = decimalOrNull(d.servingsPerPack, "Servings per pack");
  if (perPack != null && Decimal.from(perPack).compare(0) <= 0) throw new HttpError(400, "Servings per pack must be above zero.");
  return {
    serving: { quantity, unit: servingUnit, grams },
    servingsPerPack: perPack,
    basis,
    declared: declaredOf(d.declared),
    ingredientList: text(d.ingredientList, 2000) || null,
    allergenStatement: text(d.allergenStatement, 500) || null,
  };
}

export function cleanProductInput(raw: unknown): CleanProduct {
  const d = (raw ?? {}) as Partial<ProductInput>;
  const brand = text(d.brand, 120);
  const productName = text(d.productName, 160);
  if (!brand) throw new HttpError(400, "Enter the brand.");
  if (!productName) throw new HttpError(400, "Enter the product name.");
  const market = text(d.marketCountry, 2).toUpperCase();
  if (market && !/^[A-Z]{2}$/.test(market)) throw new HttpError(400, "Market country is a two-letter code, such as IN.");
  const rawUnit = d.packageUnit as PackageUnit | "" | null | undefined;
  const packageUnit = rawUnit == null || rawUnit === "" ? null : rawUnit;
  if (packageUnit != null && !PACKAGE_UNITS.includes(packageUnit)) throw new HttpError(400, "Package unit must be g, ml or count.");
  const packageQuantity = decimalOrNull(d.packageQuantity, "Package size");
  if (packageQuantity != null && Decimal.from(packageQuantity).compare(0) <= 0) throw new HttpError(400, "Package size must be above zero.");
  const gtinText = text(d.gtin, 32);
  const gtin = gtinText ? parseGtin(gtinText) : null;
  if (gtinText && !gtin) throw new HttpError(400, "That barcode isn't a valid GTIN-8, GTIN-12, GTIN-13 or GTIN-14. Check the digits, or leave it blank.");
  return {
    ...cleanLabel(raw),
    brand,
    brandKey: brand.toLowerCase(),
    productName,
    variant: text(d.variant, 80) || null,
    category: text(d.category, 60) || null,
    marketCountry: market || "IN",
    packageQuantity,
    packageUnit,
    gtin,
  };
}

function checked(input: CleanLabel) {
  try {
    return labelNutrition({ basis: input.basis, serving: input.serving, declared: input.declared });
  } catch (err) {
    if (err instanceof ProductInputError) throw new HttpError(400, err.message);
    throw err;
  }
}

/* ───────────── Rows ───────────── */

interface LabelRow {
  id: string;
  version: number;
  servingQuantity: string;
  servingUnit: LabelServing["unit"];
  servingGrams: string | null;
  servingsPerPack: string | null;
  basis: LabelBasis;
  ingredientList: string | null;
  allergenStatement: string | null;
  verificationStatus: ProductLabel["verificationStatus"];
  capturedAt: string;
  facts: { code: NutrientCode; value: string; unit: string }[] | null;
}

interface ProductRow {
  id: string;
  brand_name: string;
  product_name: string;
  variant: string | null;
  category: string | null;
  market_country: string;
  package_quantity: string | null;
  package_unit: PackageUnit | null;
  status: ProductRecord["status"];
  created_at: string;
  updated_at: string;
  barcodes: { gtin: string; barcodeType: GtinType; verified: boolean }[] | null;
  label: LabelRow | null;
}

const PRODUCT_SELECT = `
  SELECT p.id, b.brand_name, p.product_name, p.variant, p.category, p.market_country, p.package_quantity::text AS package_quantity, p.package_unit, p.status, p.created_at, p.updated_at,
         (SELECT json_agg(json_build_object('gtin', c.gtin, 'barcodeType', c.barcode_type, 'verified', c.verified) ORDER BY c.gtin)
            FROM nutrition.product_barcodes c WHERE c.product_id = p.id) AS barcodes,
         (SELECT json_build_object('id', l.id, 'version', l.version, 'servingQuantity', l.serving_size_value::text, 'servingUnit', l.serving_size_unit, 'servingGrams', l.serving_grams::text,
                                   'servingsPerPack', l.servings_per_pack::text, 'basis', l.nutrition_basis, 'ingredientList', l.ingredient_list, 'allergenStatement', l.allergen_statement,
                                   'verificationStatus', l.verification_status, 'capturedAt', l.captured_at,
                                   'facts', (SELECT json_agg(json_build_object('code', f.nutrient_code, 'value', f.value::text, 'unit', f.unit)) FROM nutrition.product_nutrient_facts f WHERE f.label_version_id = l.id))
            FROM nutrition.product_label_versions l WHERE l.product_id = p.id ORDER BY l.version DESC LIMIT 1) AS label
    FROM nutrition.products p
    JOIN nutrition.brands b ON b.id = p.brand_id`;

const dec = (v: string | null | undefined) => (v == null ? null : Decimal.from(v).toString());

function toRecord(row: ProductRow): ProductRecord {
  const label = row.label;
  if (!label) throw new HttpError(500, "Product is missing its label.");
  const declared: NutrientValues = {};
  for (const fact of label.facts ?? []) declared[fact.code] = Decimal.from(fact.value).toString();
  const serving: LabelServing = { quantity: Decimal.from(label.servingQuantity).toString(), unit: label.servingUnit, grams: dec(label.servingGrams) };
  let math;
  try {
    math = labelNutrition({ basis: label.basis, serving, declared });
  } catch (err) {
    if (err instanceof ProductInputError) throw new HttpError(500, "The stored label couldn't be read back.");
    throw err;
  }
  return {
    id: row.id,
    brand: row.brand_name,
    productName: row.product_name,
    variant: row.variant,
    category: row.category,
    marketCountry: row.market_country,
    packageQuantity: dec(row.package_quantity),
    packageUnit: row.package_unit,
    status: row.status,
    barcodes: row.barcodes ?? [],
    label: {
      id: label.id,
      version: Number(label.version),
      serving,
      basis: label.basis,
      declared,
      ingredientList: label.ingredientList,
      allergenStatement: label.allergenStatement,
      verificationStatus: label.verificationStatus,
      capturedAt: new Date(label.capturedAt).toISOString(),
      per100: math.per100,
      per100Basis: math.per100Basis,
      perServing: math.perServing,
      warnings: math.warnings,
    },
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/* ───────────── Reads ───────────── */

export async function getProduct(userId: string, id: string): Promise<ProductRecord | null> {
  if (!UUID.test(id)) return null;
  const rows = await query<ProductRow>(`${PRODUCT_SELECT} WHERE p.id = $2::uuid AND p.owner_user_id = $1::uuid`, [userId, id]);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function findByBarcode(userId: string, gtin: string): Promise<ProductRecord | null> {
  const parsed = parseGtin(gtin);
  if (!parsed) return null;
  const rows = await query<ProductRow>(
    `${PRODUCT_SELECT} WHERE p.owner_user_id = $1::uuid AND EXISTS (SELECT 1 FROM nutrition.product_barcodes c WHERE c.product_id = p.id AND c.gtin = $2)`,
    [userId, parsed.gtin],
  );
  return rows[0] ? toRecord(rows[0]) : null;
}

const like = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

/** The person's own active products. Flavours and markets are separate rows; nothing is merged. */
export async function searchProducts(userId: string, text: string): Promise<ProductRecord[]> {
  const q = text.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 80);
  if (q.length < 2) return [];
  const rows = await query<ProductRow>(
    `${PRODUCT_SELECT}
      WHERE p.owner_user_id = $1::uuid AND p.status = 'active'
        AND (b.normalized_name LIKE $2 || '%' ESCAPE '\\'
          OR lower(p.product_name) LIKE '%' || $2 || '%' ESCAPE '\\'
          OR lower(COALESCE(p.variant, '')) LIKE '%' || $2 || '%' ESCAPE '\\'
          OR similarity(lower(p.product_name), $3) > 0.3)
      ORDER BY similarity(lower(b.brand_name || ' ' || p.product_name || ' ' || COALESCE(p.variant, '')), $3) DESC
      LIMIT 25`,
    [userId, like(q), q],
  );
  return rows.map(toRecord);
}

export async function listMyProducts(userId: string): Promise<ProductRecord[]> {
  const rows = await query<ProductRow>(`${PRODUCT_SELECT} WHERE p.owner_user_id = $1::uuid AND p.status = 'active' ORDER BY p.updated_at DESC LIMIT 200`, [userId]);
  return rows.map(toRecord);
}

/* ───────────── Writes ───────────── */

async function ownBrand(userId: string, brand: string, brandKey: string): Promise<string> {
  const rows = await query<{ id: string }>(
    `INSERT INTO nutrition.brands (owner_user_id, brand_name, normalized_name)
     VALUES ($1::uuid, $2, $3)
     ON CONFLICT (owner_user_id, normalized_name) DO UPDATE SET active = TRUE
     RETURNING id`,
    [userId, brand, brandKey],
  );
  return rows[0].id;
}

async function insertLabel(productId: string, version: number, input: CleanLabel): Promise<void> {
  const rows = await query<{ id: string }>(
    `INSERT INTO nutrition.product_label_versions (product_id, version, serving_size_value, serving_size_unit, serving_grams, servings_per_pack, nutrition_basis, ingredient_list, allergen_statement, verification_status)
     VALUES ($1::uuid, $2, $3::numeric, $4, $5::numeric, $6::numeric, $7, $8, $9, 'user_confirmed')
     RETURNING id`,
    [productId, version, input.serving.quantity, input.serving.unit, input.serving.grams, input.servingsPerPack, input.basis, input.ingredientList, input.allergenStatement],
  );
  const codes = NUTRIENT_CODES.filter((code) => input.declared[code] != null);
  await query(
    `INSERT INTO nutrition.product_nutrient_facts (label_version_id, nutrient_code, value, unit, declared_basis, verified)
     SELECT $1::uuid, r.code, r.value::numeric, r.unit, $2, TRUE
       FROM unnest($3::text[], $4::text[], $5::text[]) AS r(code, value, unit)`,
    [rows[0].id, input.basis, codes, codes.map((code) => input.declared[code]), codes.map((code) => NUTRIENT_BY_CODE[code].unit)],
  );
}

async function takenBarcode(userId: string, gtin: string): Promise<boolean> {
  const rows = await query<{ product_id: string }>(`SELECT product_id FROM nutrition.product_barcodes WHERE owner_user_id = $1::uuid AND gtin = $2`, [userId, gtin]);
  return rows.length > 0;
}

/** Saves a pack the person has checked. Version 1 of the label, status active, values marked user-confirmed. */
export async function createProduct(userId: string, raw: unknown): Promise<ProductRecord> {
  await ensureReferenceFoods();
  const input = cleanProductInput(raw);
  checked(input);
  if (input.gtin && (await takenBarcode(userId, input.gtin.gtin))) throw new HttpError(409, "You already have a product with this barcode. Open it and add a new label if the pack changed.", "barcode_exists");
  const id = randomUUID();
  const brandId = await ownBrand(userId, input.brand, input.brandKey);
  await query(
    `INSERT INTO nutrition.products (id, owner_user_id, brand_id, product_name, variant, category, market_country, package_quantity, package_unit, status)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8::numeric, $9, 'active')`,
    [id, userId, brandId, input.productName, input.variant, input.category, input.marketCountry, input.packageQuantity, input.packageUnit],
  );
  try {
    if (input.gtin) {
      await query(
        `INSERT INTO nutrition.product_barcodes (product_id, owner_user_id, gtin, barcode_type, market_country, verified) VALUES ($1::uuid, $2::uuid, $3, $4, $5, TRUE)`,
        [id, userId, input.gtin.gtin, input.gtin.barcodeType, input.marketCountry],
      );
    }
    await insertLabel(id, 1, input);
  } catch (err) {
    await query(`DELETE FROM nutrition.products WHERE id = $1::uuid AND owner_user_id = $2::uuid`, [id, userId]);
    if (isUniqueViolation(err)) throw new HttpError(409, "You already have a product with this barcode. Open it and add a new label if the pack changed.", "barcode_exists");
    throw err;
  }
  const product = await getProduct(userId, id);
  if (!product) throw new HttpError(500, "The product was not saved.");
  return product;
}

async function owned(userId: string, id: string): Promise<ProductRecord> {
  const product = await getProduct(userId, id);
  if (!product) throw new HttpError(404, "That product doesn't exist.");
  return product;
}

/** A reformulation. The previous label version stays as it was, so meals logged from it don't change. */
export async function addLabelVersion(userId: string, id: string, raw: unknown): Promise<ProductRecord> {
  await ensureReferenceFoods();
  const current = await owned(userId, id);
  const input = cleanLabel(raw);
  checked(input);
  const [{ next }] = await query<{ next: number }>(`SELECT COALESCE(MAX(version), 0) + 1 AS next FROM nutrition.product_label_versions WHERE product_id = $1::uuid`, [current.id]);
  await insertLabel(current.id, Number(next), input);
  await query(`UPDATE nutrition.products SET status = 'active', updated_at = now() WHERE id = $1::uuid AND owner_user_id = $2::uuid`, [current.id, userId]);
  const product = await getProduct(userId, current.id);
  if (!product) throw new HttpError(500, "The label was not saved.");
  return product;
}

/** Hides the product from search. Logged meals keep the label version they were saved with. */
export async function discontinueProduct(userId: string, id: string): Promise<void> {
  const rows = await query<{ id: string }>(`UPDATE nutrition.products SET status = 'discontinued', updated_at = now() WHERE id = $1::uuid AND owner_user_id = $2::uuid RETURNING id`, [id, userId]);
  if (!rows[0]) throw new HttpError(404, "That product doesn't exist.");
}
