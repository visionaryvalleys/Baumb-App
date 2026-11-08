import { describe, expect, it } from "vitest";
import { isLocalDate, isOnStep, isTimeZone, rirToRpe, roundLoadKg, rpeToRir, toKg } from "./units";

describe("workout units", () => {
  it("stores load in kilograms", () => {
    expect(toKg(100, "kg")).toBe(100);
    expect(toKg(100, "lb")).toBeCloseTo(45.359237, 6);
  });

  it("rounds a load to the available increment", () => {
    expect(roundLoadKg(61.3, 2.5)).toBe(62.5);
    expect(roundLoadKg(61.2, 1.25)).toBe(61.25);
    expect(roundLoadKg(61.3, 0)).toBe(61.3);
  });

  it("maps RIR and RPE both ways and refuses values outside the scale", () => {
    expect(rirToRpe(2)).toBe(8);
    expect(rpeToRir(10)).toBe(0);
    expect(rirToRpe(10)).toBeNull();
    expect(rpeToRir(0)).toBeNull();
  });

  it("checks half steps", () => {
    expect(isOnStep(7.5, 0.5)).toBe(true);
    expect(isOnStep(7.25, 0.5)).toBe(false);
  });

  it("accepts only real calendar dates", () => {
    expect(isLocalDate("2026-11-05")).toBe(true);
    expect(isLocalDate("2028-02-29")).toBe(true);
    expect(isLocalDate("2026-02-29")).toBe(false);
    expect(isLocalDate("2026-11-5")).toBe(false);
    expect(isLocalDate(20261105)).toBe(false);
  });

  it("accepts only IANA zones the runtime knows", () => {
    expect(isTimeZone("Asia/Kolkata")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});
