import { expect, it, vi } from "vitest";
import { calendarPeriodStart } from "./calendarPeriods";
import {
  createHistoryRangeStore,
  HistoryRangeFailure,
  validateHistoryRange,
  historyRangeInputTime,
  type HistoryRangeResult,
} from "./HistoryRange";

const query = {
  start: Date.parse("2026-11-01T00:00:00+08:00"),
  end: Date.parse("2026-11-03T00:00:00+08:00"),
};
const result: HistoryRangeResult = {
  ...query,
  packet: { data: [], updatedAt: null },
};

it("validates interval bounds before requesting and keeps empty range separate from live history", async () => {
  const loader = vi.fn().mockResolvedValue(result);
  const store = createHistoryRangeStore("SHFE.cu2701", "日K", loader);
  expect(() => validateHistoryRange("未知周期", query)).toThrow("不支持");
  expect(() =>
    validateHistoryRange("日K", { ...query, end: query.start }),
  ).toThrow("晚于");
  expect(() =>
    validateHistoryRange("分时", {
      ...query,
      end: query.start + 12001 * 60000,
    }),
  ).toThrow("12000");
  expect(() =>
    validateHistoryRange("日K", {
      ...query,
      end: query.start + 3661 * 86400000,
    }),
  ).toThrow("3660");
  await store.query({ ...query, end: Number.NaN });
  expect(loader).not.toHaveBeenCalled();
  await store.query(query);
  expect(store.getSnapshot().result).toEqual(result);
  loader.mockRejectedValueOnce(new HistoryRangeFailure("需要专业版权限。"));
  await store.query(query);
  expect(store.getSnapshot()).toMatchObject({
    result,
    pending: false,
    error: "需要专业版权限。",
  });
  store.reset();
  expect(store.getSnapshot().result).toBeNull();
});

it("requires full Shanghai calendar boundaries and parses month and year inputs", () => {
  expect(
    calendarPeriodStart(Date.parse("2026-01-04T23:59:00+08:00"), "周K"),
  ).toBe(Date.parse("2025-12-29T00:00:00+08:00"));
  expect(
    calendarPeriodStart(Date.parse("2026-01-05T00:00:00+08:00"), "周K"),
  ).toBe(Date.parse("2026-01-05T00:00:00+08:00"));
  for (const [period, start, end] of [
    ["周K", "2025-12-29", "2026-01-12"],
    ["月K", "2024-02", "2024-03"],
    ["年K", "2025", "2027"],
  ]) {
    const request = {
      start: historyRangeInputTime(start, period),
      end: historyRangeInputTime(end, period),
    };
    expect(() => validateHistoryRange(period, request)).not.toThrow();
    expect(() =>
      validateHistoryRange(period, { ...request, end: request.end - 1 }),
    ).toThrow("零点");
    expect(() =>
      validateHistoryRange(period, {
        ...request,
        start: request.start + 86400000,
      }),
    ).toThrow("零点");
  }
  expect(
    historyRangeInputTime("2024-03", "月K") -
      historyRangeInputTime("2024-02", "月K"),
  ).toBe(29 * 86400000);
  expect(new Date(historyRangeInputTime("2025", "年K")).toISOString()).toBe(
    "2024-12-31T16:00:00.000Z",
  );
  expect(historyRangeInputTime("25", "年K")).toBeNaN();
});

it("prevents duplicate requests and ignores late results after cancellation or returning live", async () => {
  let finish!: (result: HistoryRangeResult) => void;
  const loader = vi.fn(
    () =>
      new Promise<HistoryRangeResult>((resolve) => {
        finish = resolve;
      }),
  );
  const store = createHistoryRangeStore("SHFE.cu2701", "日K", loader);
  const pending = store.query(query);
  await store.query(query);
  expect(loader).toHaveBeenCalledTimes(1);
  store.cancel();
  finish(result);
  expect(await pending).toBeNull();
  expect(store.getSnapshot()).toEqual({
    result: null,
    pending: false,
    error: null,
  });
  const again = store.query(query);
  store.reset();
  finish(result);
  await again;
  expect(store.getSnapshot().result).toBeNull();
});
