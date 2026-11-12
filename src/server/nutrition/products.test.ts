import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { HttpError } from "../http";

vi.mock("server-only", () => ({}));
vi.mock("./seed", () => ({ ensureReferenceFoods: async () => {} }));
vi.mock("../db", () => ({
  query: vi.fn(),
  isUniqueViolation: (err: unknown) => (err as { code?: string }).code === "23505",
}));

const query = (await import("../db")).query as unknown as Mock;
const { cleanProductInput, createProduct, addLabelVersion, searchProducts } = await import("./products");

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const pack = {
  confirmed: true,
  brand: "Example",
  productName: "Plant protein",
  variant: "Chocolate",
  marketCountry: "in",
  gtin: "0360 0029 1452",
  servingQuantity: "35",
  servingUnit: "g" as const,
  basis: "per_serving" as const,
  declared: { energy_kcal: "140", protein_g: "24", carbohydrate_g: "5", fat_g: "3" },
};

const stored = {
  id: "11111111-1111-4111-8111-111111111111",
  brand_name: "Example",
  product_name: "Plant protein",
  variant: "Chocolate",
  category: null,
  market_country: "IN",
  package_quantity: null,
  package_unit: null,
  status: "active",
  created_at: "2026-11-11T00:00:00Z",
  updated_at: "2026-11-11T00:00:00Z",
  barcodes: [{ gtin: "036000291452", barcodeType: "GTIN-12", verified: true }],
  label: {
    id: "22222222-2222-4222-8222-222222222222",
    version: 1,
    servingQuantity: "35",
    servingUnit: "g",
    servingGrams: null,
    servingsPerPack: null,
    basis: "per_serving",
    ingredientList: null,
    allergenStatement: null,
    verificationStatus: "user_confirmed",
    capturedAt: "2026-11-11T00:00:00Z",
    facts: [
      { code: "energy_kcal", value: "140", unit: "kcal" },
      { code: "protein_g", value: "24", unit: "g" },
      { code: "carbohydrate_g", value: "5", unit: "g" },
      { code: "fat_g", value: "3", unit: "g" },
    ],
  },
};

beforeEach(() => query.mockReset());

describe("cleanProductInput", () => {
  it("keeps flavours distinct, stores a GTIN as text and does not invent fibre", () => {
    const chocolate = cleanProductInput(pack);
    const vanilla = cleanProductInput({ ...pack, variant: "Vanilla", gtin: "" });
    expect(chocolate.variant).toBe("Chocolate");
    expect(vanilla.variant).toBe("Vanilla");
    expect(chocolate.gtin).toEqual({ gtin: "036000291452", barcodeType: "GTIN-12" });
    expect(chocolate.marketCountry).toBe("IN");
    expect(chocolate.declared.fibre_g).toBeUndefined();
    expect(chocolate.declared.protein_g).toBe("24");
  });

  it("refuses an unconfirmed label, a bad barcode and a missing energy", () => {
    expect(() => cleanProductInput({ ...pack, confirmed: false })).toThrow(/confirm/i);
    expect(() => cleanProductInput({ ...pack, gtin: "036000291453" })).toThrow(HttpError);
    expect(() => cleanProductInput({ ...pack, declared: { protein_g: "24", carbohydrate_g: "5", fat_g: "3" } })).toThrow(/Energy/);
  });
});

describe("createProduct", () => {
  it("writes a user-confirmed label and the barcode text, without a fibre fact", async () => {
    query.mockImplementation(async (sql: string) => {
      if (typeof sql !== "string") return [];
      if (sql.includes("product_barcodes WHERE owner")) return [];
      if (sql.includes("INSERT INTO nutrition.brands")) return [{ id: "b1" }];
      if (sql.includes("INSERT INTO nutrition.product_label_versions")) return [{ id: "l1" }];
      if (sql.includes("FROM nutrition.products p")) return [stored];
      return [];
    });
    const product = await createProduct(USER, pack);
    const barcode = query.mock.calls.find((c) => String(c[0]).includes("INSERT INTO nutrition.product_barcodes"))!;
    expect(barcode[1]).toEqual([expect.any(String), USER, "036000291452", "GTIN-12", "IN"]);
    const label = query.mock.calls.find((c) => String(c[0]).includes("INSERT INTO nutrition.product_label_versions"))!;
    expect(String(label[0])).toContain("'user_confirmed'");
    const facts = query.mock.calls.find((c) => String(c[0]).includes("product_nutrient_facts"))!;
    expect(facts[1][1]).toBe("per_serving");
    expect(facts[1][2]).toEqual(["energy_kcal", "protein_g", "carbohydrate_g", "fat_g"]);
    expect(product.label.per100?.protein_g).toBe("68.571428571");
    expect(product.label.declared.fibre_g).toBeUndefined();
    expect(product.label.perServing?.incomplete).toContain("fibre_g");
    expect(product.label.verificationStatus).toBe("user_confirmed");
  });

  it("does not create a second product when this person already has the barcode", async () => {
    query.mockResolvedValue([{ product_id: "existing" }]);
    await expect(createProduct(USER, pack)).rejects.toMatchObject({ status: 409, code: "barcode_exists" });
    expect(query.mock.calls.some((c) => String(c[0]).includes("INSERT INTO nutrition.products"))).toBe(false);
  });
});

describe("addLabelVersion", () => {
  it("inserts the next version and does not update the previous facts", async () => {
    query.mockImplementation(async (sql: string) => {
      if (typeof sql !== "string") return [];
      if (sql.includes("MAX(version)")) return [{ next: 2 }];
      if (sql.includes("INSERT INTO nutrition.product_label_versions")) return [{ id: "l2" }];
      if (sql.includes("FROM nutrition.products p")) return [stored];
      return [];
    });
    await addLabelVersion(USER, stored.id, { ...pack, declared: { ...pack.declared, protein_g: "25" } });
    const insert = query.mock.calls.find((c) => String(c[0]).includes("INSERT INTO nutrition.product_label_versions"))!;
    expect(insert[1][1]).toBe(2);
    expect(query.mock.calls.some((c) => String(c[0]).includes("UPDATE nutrition.product_nutrient_facts"))).toBe(false);
  });
});

describe("searchProducts", () => {
  it("searches only this person's products", async () => {
    query.mockResolvedValue([]);
    await searchProducts(USER, "plant protein");
    expect(query.mock.calls[0][1][0]).toBe(USER);
    expect(String(query.mock.calls[0][0])).toContain("p.owner_user_id");
  });
});
