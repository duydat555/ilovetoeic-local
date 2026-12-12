import { describe, expect, it } from "@jest/globals";
import { formatMinutes, wholeMinutes } from "../src/features/format-duration";

describe("formatMinutes", () => {
  it("rounds fractional server minutes instead of printing float noise", () => {
    expect(formatMinutes(2834.0999999999909)).toBe("47 giờ 14 phút");
    expect(formatMinutes(14.0999999999909)).toBe("14 phút");
  });
  it("uses minutes below an hour and drops zero minutes", () => {
    expect(formatMinutes(0)).toBe("0 phút");
    expect(formatMinutes(59.4)).toBe("59 phút");
    expect(formatMinutes(60)).toBe("1 giờ");
    expect(formatMinutes(125)).toBe("2 giờ 5 phút");
  });
  it("carries a rounded-up minute into the hour", () => {
    expect(formatMinutes(119.6)).toBe("2 giờ");
  });
  it("treats invalid or negative values as zero", () => {
    expect(formatMinutes(NaN)).toBe("0 phút");
    expect(formatMinutes(-5)).toBe("0 phút");
    expect(wholeMinutes(Infinity)).toBe(0);
  });
});
