import { describe, expect, it } from "vitest";
import { Decimal, dec } from "./decimal";
import { amountsFor, checkEnergyConsistency, checkPhysicalBounds, displayValue, impliedEnergyKcal, millilitresToGrams, portionGrams, scalePer100, sumAmounts, toPer100 } from "./nutrition-math";

describe("Decimal", () => {
  it("adds without binary float error", () => {
    expect(dec("0.1").add("0.2").toString()).toBe("0.3");
    expect(dec("1.005").add("0").toString()).toBe("1.005");
  });

  it("parses numbers, signs and exponents", () => {
    expect(dec(113.3).toString()).toBe("113.3");
    expect(dec("-0.25").toString()).toBe("-0.25");
    expect(dec(1e-7).toString()).toBe("0.0000001");
    expect(dec(1.5e3).toString()).toBe("1500");
    expect(dec("007.50").toString()).toBe("7.5");
    expect(Decimal.parse("abc")).toBeNull();
    expect(Decimal.parse(Number.NaN)).toBeNull();
    expect(() => dec("")).toThrow(RangeError);
    expect(() => dec(".")).toThrow(RangeError);
  });

  it("multiplies and divides exactly, rounding half up only at the ninth place", () => {
    expect(dec("2.5").mul("4").toString()).toBe("10");
    expect(dec("1").div("3").toString()).toBe("0.333333333");
    expect(dec("2").div("3").toString()).toBe("0.666666667");
    expect(dec("10").div("4").toString()).toBe("2.5");
    expect(() => dec("1").div("0")).toThrow(RangeError);
  });

  it("rounds half away from zero at the requested places", () => {
    expect(dec("2.345").round(2).toString()).toBe("2.35");
    expect(dec("2.344").round(2).toString()).toBe("2.34");
    expect(dec("-2.345").round(2).toString()).toBe("-2.35");
    expect(dec("0.5").round(0).toString()).toBe("1");
    expect(dec("1.5").round(0).toString()).toBe("2");
    expect(dec("-0.4").round(0).toString()).toBe("0");
    expect(dec("12.3").toFixed(2)).toBe("12.30");
    expect(dec("12").toFixed(0)).toBe("12");
  });

  it("compares", () => {
    expect(dec("1.10").equals("1.1")).toBe(true);
    expect(dec("1").compare("2")).toBe(-1);
    expect(dec("3").compare("2")).toBe(1);
    expect(dec("-1").isNegative()).toBe(true);
    expect(dec("0").isZero()).toBe(true);
  });
});

describe("nutrition math", () => {
  // IFCT 2017 L002 cow milk, whole: 72.9 kcal, 3.26 g protein, 4.94 g carbohydrate, 4.48 g fat, 0 fibre per 100 g.
  const milk = { energy_kcal: "72.9", protein_g: "3.26", carbohydrate_g: "4.94", fat_g: "4.48", fibre_g: "0" };

  it("scales per-100 values to an amount: 206 g of milk", () => {
    // 72.9 × 206 / 100 = 150.174; 3.26 × 2.06 = 6.7156; 4.94 × 2.06 = 10.1764; 4.48 × 2.06 = 9.2288
    expect(scalePer100("72.9", "206")).toBe("150.174");
    const glass = amountsFor(milk, "206");
    expect(glass.values).toEqual({ energy_kcal: "150.174", protein_g: "6.7156", carbohydrate_g: "10.1764", fat_g: "9.2288", fibre_g: "0" });
    expect(glass.incomplete).toEqual([]);
  });

  it("converts a measured amount back to per 100", () => {
    // A label: 12 g protein in a 40 g serving → 30 g per 100 g
    expect(toPer100("12", "40")).toBe("30");
    // 150 kcal per 206 g → 72.815533981 per 100 g (rounded at the ninth place)
    expect(toPer100("150", "206")).toBe("72.815533981");
    expect(() => toPer100("1", "0")).toThrow(RangeError);
  });

  it("portion and volume conversions", () => {
    expect(portionGrams("2.5", "40")).toBe("100");
    expect(portionGrams("3", "33.3")).toBe("99.9");
    expect(millilitresToGrams("200", "1.03")).toBe("206");
  });

  it("reports missing required nutrients instead of inventing zero", () => {
    const partial = amountsFor({ energy_kcal: "100", protein_g: "5", carbohydrate_g: "10", fat_g: "2" }, "50");
    expect(partial.values).toEqual({ energy_kcal: "50", protein_g: "2.5", carbohydrate_g: "5", fat_g: "1" });
    expect(partial.incomplete).toEqual(["fibre_g"]);
  });

  it("sums several foods and carries incompleteness through", () => {
    const a = amountsFor(milk, "100"); // complete, no sodium
    const b = amountsFor({ energy_kcal: "200", protein_g: "4", carbohydrate_g: "30", fat_g: "7", fibre_g: "1.5", sodium_mg: "300" }, "50");
    const c = amountsFor({ energy_kcal: "90", protein_g: "1", carbohydrate_g: "20", fat_g: "0.5" }, "100"); // fibre missing
    const total = sumAmounts([a, b, c]);
    // energy 72.9 + 100 + 90 = 262.9; protein 3.26 + 2 + 1 = 6.26; carbs 4.94 + 15 + 20 = 39.94; fat 4.48 + 3.5 + 0.5 = 8.48
    expect(total.values.energy_kcal).toBe("262.9");
    expect(total.values.protein_g).toBe("6.26");
    expect(total.values.carbohydrate_g).toBe("39.94");
    expect(total.values.fat_g).toBe("8.48");
    // fibre is known for a and b only: partial sum 0.75, flagged incomplete
    expect(total.values.fibre_g).toBe("0.75");
    // sodium is reported by b only: 150, flagged incomplete because a and c don't have it
    expect(total.values.sodium_mg).toBe("150");
    expect(total.incomplete).toEqual(["fibre_g", "sodium_mg"]);
  });

  it("an empty meal is complete and zero-less", () => {
    expect(sumAmounts([])).toEqual({ values: {}, incomplete: [] });
  });

  it("rounds only at display time", () => {
    expect(displayValue("energy_kcal", "150.174")).toBe("150");
    expect(displayValue("protein_g", "6.7156")).toBe("6.7");
    expect(displayValue("protein_g", "6.75")).toBe("6.8");
    expect(displayValue("sodium_mg", null)).toBeNull();
  });

  it("checks energy against the macros", () => {
    // 4×3.26 + 4×4.94 + 9×4.48 + 2×0 = 13.04 + 19.76 + 40.32 = 73.12
    expect(impliedEnergyKcal(milk)).toBe("73.12");
    expect(checkEnergyConsistency(milk)).toEqual({ ok: true, impliedKcal: "73.12" });
    const wrong = checkEnergyConsistency({ ...milk, energy_kcal: "200" });
    expect(wrong.ok).toBe(false);
    expect(impliedEnergyKcal({ protein_g: "1" })).toBeNull();
    expect(checkEnergyConsistency({ protein_g: "1" })).toEqual({ ok: true, impliedKcal: null });
  });

  it("rejects impossible values", () => {
    expect(checkPhysicalBounds(milk)).toBeNull();
    expect(checkPhysicalBounds({ protein_g: "-1" })).toMatch(/negative/);
    expect(checkPhysicalBounds({ protein_g: "60", carbohydrate_g: "60" })).toMatch(/more than 100 g/);
    expect(checkPhysicalBounds({ energy_kcal: "950" })).toMatch(/pure fat/);
    expect(checkPhysicalBounds({ carbohydrate_g: "10", sugars_g: "20" })).toMatch(/sugars/i);
    expect(checkPhysicalBounds({ fat_g: "1", saturated_fat_g: "5" })).toMatch(/saturated/i);
    expect(checkPhysicalBounds({ protein_g: "x" as string })).toMatch(/not a number/);
  });
});
