import { describe, expect, it } from "vitest";
import { gtinCheckDigit, labelNutrition, parseGtin, productPortion, ProductInputError } from "./product-math";

describe("parseGtin", () => {
  it("keeps a GTIN as text, including a leading zero, and checks the digit", () => {
    expect(gtinCheckDigit("03600029145")).toBe("2");
    expect(parseGtin("036000291452")).toEqual({ gtin: "036000291452", barcodeType: "GTIN-12" });
    expect(parseGtin("0360 0029 1452")).toEqual({ gtin: "036000291452", barcodeType: "GTIN-12" });
    expect(parseGtin("036000291453")).toBeNull();
    expect(parseGtin("12345")).toBeNull();
    expect(parseGtin("")).toBeNull();
  });

  it("accepts GTIN-8, GTIN-13 and GTIN-14 only when the check digit matches", () => {
    const make = (body: string) => body + gtinCheckDigit(body);
    expect(parseGtin(make("9638507"))?.barcodeType).toBe("GTIN-8");
    expect(parseGtin(make("400638133393"))?.barcodeType).toBe("GTIN-13");
    expect(parseGtin(make("0001234567890"))?.barcodeType).toBe("GTIN-14");
    expect(parseGtin(`${make("9638507")}9`)).toBeNull();
  });
});

const core = { energy_kcal: "140", protein_g: "24", carbohydrate_g: "5", fat_g: "3" };

describe("labelNutrition", () => {
  it("converts a per-serving label to per 100 g exactly", () => {
    const label = labelNutrition({ basis: "per_serving", serving: { quantity: "35", unit: "g", grams: null }, declared: { ...core, fibre_g: "2" } });
    // 24 / 35 × 100 = 68.571428571
    expect(label.per100?.protein_g).toBe("68.571428571");
    expect(label.per100?.energy_kcal).toBe("400");
    expect(label.per100Basis).toBe("per_100_g");
    expect(label.perServing?.values.protein_g).toBe("24");
  });

  it("leaves fibre missing instead of zero, and a logged serving stays incomplete", () => {
    const label = labelNutrition({ basis: "per_serving", serving: { quantity: "50", unit: "g", grams: null }, declared: core });
    expect(label.per100?.fibre_g).toBeUndefined();
    expect(label.perServing?.incomplete).toContain("fibre_g");
    expect(label.perServing?.values.fibre_g).toBeUndefined();
    const eaten = productPortion(label, "2", "serving");
    expect(eaten.values.protein_g).toBe("48");
    expect(eaten.values.fibre_g).toBeUndefined();
    expect(eaten.incomplete).toContain("fibre_g");
    const weighed = productPortion(label, "50", "g");
    expect(weighed.values.protein_g).toBe("24");
  });

  it("does not invent a gram weight for a scoop", () => {
    const label = labelNutrition({ basis: "per_serving", serving: { quantity: "1", unit: "piece", grams: null }, declared: core });
    expect(label.per100).toBeNull();
    expect(label.perServing?.values.protein_g).toBe("24");
    expect(label.warnings.map((w) => w.code)).toContain("piece_weight_unknown");
    expect(() => productPortion(label, "30", "g")).toThrow(ProductInputError);
    expect(productPortion(label, "1", "serving").values.protein_g).toBe("24");
  });

  it("uses a printed piece weight and never converts millilitres to grams", () => {
    const weighed = labelNutrition({ basis: "per_serving", serving: { quantity: "1", unit: "piece", grams: "35" }, declared: core });
    expect(weighed.per100?.protein_g).toBe("68.571428571");
    expect(weighed.warnings).toEqual([]);
    const drink = labelNutrition({ basis: "per_100_ml", serving: { quantity: "200", unit: "ml", grams: null }, declared: { energy_kcal: "42", protein_g: "3.4", carbohydrate_g: "5", fat_g: "1" } });
    expect(drink.per100Basis).toBe("per_100_ml");
    expect(drink.perServing?.values.protein_g).toBe("6.8");
    expect(() => productPortion(drink, "200", "g")).toThrow(/density/);
  });

  it("rejects a label whose nutrients cannot fit in 100 g", () => {
    expect(() => labelNutrition({ basis: "per_100_g", serving: { quantity: "100", unit: "g", grams: null }, declared: { ...core, protein_g: "80", carbohydrate_g: "30" } })).toThrow(/can't be right/);
  });
});
