import { describe, expect, it } from "vitest";
import { formatUnitWithClass, parseUnitAndClass } from "@/lib/userClass";

describe("userClass utility", () => {
  it("extracts class from parenthesized unit correctly", () => {
    const res1 = parseUnitAndClass("SMPN 1 Cilegon (VII-A)");
    expect(res1.unit).toBe("SMPN 1 Cilegon");
    expect(res1.className).toBe("VII-A");

    const res2 = parseUnitAndClass("SMAN 1 Jakarta (XII IPA)");
    expect(res2.unit).toBe("SMAN 1 Jakarta");
    expect(res2.className).toBe("XII IPA");
  });

  it("handles explicit className if provided", () => {
    const res = parseUnitAndClass("SMPN 1 Cilegon", "VIII-B");
    expect(res.unit).toBe("SMPN 1 Cilegon");
    expect(res.className).toBe("VIII-B");
  });

  it("handles unit without class", () => {
    const res = parseUnitAndClass("SMPN 1 Cilegon");
    expect(res.unit).toBe("SMPN 1 Cilegon");
    expect(res.className).toBe("");
  });

  it("formats school and class properly", () => {
    expect(formatUnitWithClass("SMPN 1 Cilegon", "VII-A")).toBe(
      "SMPN 1 Cilegon (VII-A)"
    );
    expect(formatUnitWithClass("SMPN 1 Cilegon (VII-A)", "IX-B")).toBe(
      "SMPN 1 Cilegon (IX-B)"
    );
    expect(formatUnitWithClass("SMPN 1 Cilegon", "")).toBe("SMPN 1 Cilegon");
  });
});
