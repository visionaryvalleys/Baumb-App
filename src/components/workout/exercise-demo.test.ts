import { describe, expect, it } from "vitest";
import { approvedDemo, demoKind } from "./exercise-demo";

describe("demoKind", () => {
  it("gives the named exercises their own movement", () => {
    const kinds = ["leg-press", "bench-press", "lat-pulldown", "overhead-press", "barbell-curl"].map((id) => demoKind(id));
    expect(kinds).toEqual(["leg-press", "bench", "pulldown", "overhead-press", "curl"]);
    expect(new Set(kinds).size).toBe(5);
  });

  it("does not invent a demo for an unknown exercise", () => {
    expect(demoKind("not-an-exercise")).toBeNull();
  });

  it("keeps the lat pulldown unpublished until a reviewed movement asset exists", () => {
    expect(approvedDemo("lat-pulldown")).toBe(false);
    expect(approvedDemo("not-an-exercise")).toBe(false);
  });
});
