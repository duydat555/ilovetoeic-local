import { describe, expect, it } from "@jest/globals";
import { sessionDraftIssue } from "../src/features/schedule-validation";

const ok = {
  title: "Part 5",
  date: "2026-12-20",
  startTime: "19:00",
  minutes: 30,
};

describe("sessionDraftIssue", () => {
  it("accepts a valid draft", () => {
    expect(sessionDraftIssue(ok)).toBeNull();
    expect(sessionDraftIssue({ ...ok, minutes: 10 })).toBeNull();
    expect(sessionDraftIssue({ ...ok, minutes: 180 })).toBeNull();
  });
  it("explains invalid minutes", () => {
    expect(sessionDraftIssue({ ...ok, minutes: 5 })).toBe(
      "Số phút phải từ 10 đến 180.",
    );
    expect(sessionDraftIssue({ ...ok, minutes: 181 })).toBe(
      "Số phút phải từ 10 đến 180.",
    );
    expect(sessionDraftIssue({ ...ok, minutes: 0 })).toBe(
      "Số phút phải từ 10 đến 180.",
    );
  });
  it("explains the other fields", () => {
    expect(sessionDraftIssue({ ...ok, title: "  " })).toMatch(/tên/);
    expect(sessionDraftIssue({ ...ok, date: "20-12-2026" })).toMatch(/Ngày/);
    expect(sessionDraftIssue({ ...ok, startTime: "25:00" })).toMatch(/Giờ/);
  });
});
