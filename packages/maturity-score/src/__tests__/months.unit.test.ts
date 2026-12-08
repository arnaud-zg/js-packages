import { describe, expect, it } from "vitest";

import { monthsBefore, monthStart } from "../domain/months";

const day = (date: Date) => date.toISOString().slice(0, 10);

describe("calendar months, in UTC", () => {
  it("finds the first day of a month some months back, across a year", () => {
    expect(day(monthStart(new Date("2026-01-15T00:00:00Z"), 2))).toBe("2025-11-01");
  });

  it("goes back the same day, clamped to a shorter month's end", () => {
    expect(day(monthsBefore(new Date("2026-05-31T12:00:00Z"), 3))).toBe("2026-02-28");
  });
});
