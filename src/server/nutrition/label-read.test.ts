import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

vi.mock("server-only", () => ({}));
const geminiJson = vi.fn();
vi.mock("../gemini", () => ({ geminiJson: (...args: unknown[]) => geminiJson(...args) }));
vi.mock("../ai", () => ({ hasProviderKey: () => true }));

const { proposalFrom, readLabel } = await import("./label-read");

const raw = {
  brand: "Example",
  productName: "Plant protein",
  variant: "Chocolate",
  gtin: "036000291453",
  packageQuantity: 500,
  packageUnit: "g",
  servingQuantity: 35,
  servingUnit: "g",
  servingGrams: 0,
  servingGramsPrinted: false,
  servingsPerPack: 0,
  servingsPrinted: false,
  basis: "per_serving",
  energyKcal: 140,
  energyPrinted: true,
  proteinG: 24,
  proteinPrinted: true,
  carbohydrateG: 5,
  carbohydratePrinted: true,
  fatG: 3,
  fatPrinted: true,
  fibreG: 0,
  fibrePrinted: false,
  sodiumMg: 0,
  sodiumPrinted: false,
  saturatedFatG: 1,
  saturatedFatPrinted: true,
  sugarsG: 2,
  sugarsPrinted: true,
  ingredientList: "Pea protein.",
  allergenStatement: "",
};

beforeEach(() => geminiJson.mockReset());

describe("proposalFrom", () => {
  it("drops a nutrient the panel did not print, including a fibre the model set to 0", () => {
    const proposal = proposalFrom(raw);
    expect(proposal.declared.fibre_g).toBeUndefined();
    expect(proposal.declared.sodium_mg).toBeUndefined();
    expect(proposal.declared.protein_g).toBe("24");
    expect(proposal.declared.saturated_fat_g).toBe("1");
    expect(proposal.unreadable).toEqual(expect.arrayContaining(["fibre", "sodium"]));
    expect(proposal.servingGrams).toBeNull();
  });

  it("keeps a printed zero and rejects a barcode whose check digit is wrong", () => {
    const proposal = proposalFrom({ ...raw, fibreG: 0, fibrePrinted: true, gtin: "036000291452" });
    expect(proposal.declared.fibre_g).toBe("0");
    expect(proposal.gtin).toBe("036000291452");
    expect(proposalFrom(raw).gtin).toBeNull();
  });

  it("refuses a photo with no product name", () => {
    expect(() => proposalFrom({ ...raw, productName: "  " })).toThrow(HttpError);
  });
});

describe("readLabel", () => {
  it("does not call Gemini without consent, and never writes", async () => {
    await expect(readLabel({ mimeType: "image/jpeg", data: "aa" }, { aiConsent: false })).rejects.toMatchObject({ status: 403, code: "ai_consent_required" });
    expect(geminiJson).not.toHaveBeenCalled();
  });

  it("returns the proposal and nothing else", async () => {
    geminiJson.mockResolvedValue(raw);
    const proposal = await readLabel({ mimeType: "image/jpeg", data: "aa" }, { aiConsent: true });
    expect(proposal.declared.fibre_g).toBeUndefined();
    expect(geminiJson.mock.calls[0][0].image).toEqual({ mimeType: "image/jpeg", data: "aa" });
  });
});
