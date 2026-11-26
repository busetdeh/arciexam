import { describe, expect, it } from "vitest";
import { calculateEndsAt, toLocalDatetimeInputString } from "@/lib/schedule";

describe("calculateEndsAt", () => {
  it("calculates exact end time for a given start time and duration", () => {
    // 2026-11-30 07:40 + 90 mins -> 09:10
    const res = calculateEndsAt("2026-11-30T07:40", 90);
    expect(res).toBe("2026-11-30T09:10");
  });

  it("handles day rollovers accurately", () => {
    // 2026-11-30 23:30 + 60 mins -> 2026-12-01 00:30
    const res = calculateEndsAt("2026-11-30T23:30", 60);
    expect(res).toBe("2026-12-01T00:30");
  });

  it("returns empty string if startsAt is empty or duration is invalid", () => {
    expect(calculateEndsAt("", 90)).toBe("");
    expect(calculateEndsAt("2026-11-30T07:40", 0)).toBe("");
    expect(calculateEndsAt("invalid-date", 90)).toBe("");
  });
});

describe("toLocalDatetimeInputString", () => {
  it("converts Date and strings properly", () => {
    expect(toLocalDatetimeInputString("")).toBe("");
    expect(toLocalDatetimeInputString(null)).toBe("");
    expect(toLocalDatetimeInputString(undefined)).toBe("");
    expect(toLocalDatetimeInputString("2026-11-30T07:40")).toBe("2026-11-30T07:40");
  });
});
