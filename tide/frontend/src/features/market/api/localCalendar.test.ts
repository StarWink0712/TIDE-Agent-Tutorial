import { expect, it } from "vitest";
import { parseCalendar } from "./localCalendar";

const payload = {
  month: "2026-10",
  source: "Shinny calendar",
  coverage_start: "2003-01-01",
  coverage_end: "2027-12-31",
  fetched_at: "2026-12-02T03:00:00+08:00",
  stale: false,
  days: Array.from({ length: 31 }, (_, index) => ({
    day: `2026-10-${String(index + 1).padStart(2, "0")}`,
    trading: index > 0,
  })),
};

it("uses supplied trading dates but does not invent night sessions or publication time", () => {
  const result = parseCalendar(payload, "2026-10");
  expect(result.updatedAt).toBeNull();
  expect(result.data.retrievedAt).toBe(payload.fetched_at);
  expect(result.data).toMatchObject({
    kind: "calendar",
    days: [
      { day: "2026-10-01", trading: false, sessions: [], sessionsKnown: false },
      ...payload.days
        .slice(1)
        .map((day) => ({ ...day, sessions: [], sessionsKnown: false })),
    ],
  });
  expect(parseCalendar({ ...payload, stale: true }, "2026-10").freshness).toBe(
    "stale",
  );
});

it("rejects missing, repeated or mismatched calendar dates", () => {
  expect(() =>
    parseCalendar({ ...payload, days: payload.days.slice(1) }, "2026-10"),
  ).toThrow("不完整");
  expect(() => parseCalendar(payload, "2026-11")).toThrow();
  expect(() =>
    parseCalendar(
      { ...payload, days: payload.days.map(() => payload.days[0]) },
      "2026-10",
    ),
  ).toThrow("日期");
});
