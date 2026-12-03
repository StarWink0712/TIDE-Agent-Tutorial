import { expect, it } from "vitest";
import { aggregateCalendarCandles } from "./calendarCandles";
import { candleArchive } from "./candleArchive";
import { contracts, generateCandles } from "./market.js";
import { mockChartHistory } from "./chartHistory";

const daily = [
  "2023-12-31T15:00:00+08:00",
  "2024-02-28T15:00:00+08:00",
  "2024-02-29T15:00:00+08:00",
  "2024-03-01T00:00:00+08:00",
  "2025-01-01T00:00:00+08:00",
].map((date, index) => ({
  time: Date.parse(date),
  label: date,
  open: 100 + index,
  close: 101 + index,
  high: 103 + index,
  low: 98 + index,
  volume: 10 + index,
  openInterest: 50 + index,
}));

it("aggregates natural months in Shanghai time, including leap days and missing months", () => {
  const before = structuredClone(daily);
  const candles = aggregateCalendarCandles(daily, "月K");
  expect(candles.map((candle) => candle.label.slice(0, 10))).toEqual([
    "2023/12/01",
    "2024/02/01",
    "2024/03/01",
    "2025/01/01",
  ]);
  expect(candles[1]).toMatchObject({
    time: Date.parse("2024-02-01T00:00:00+08:00"),
    open: 101,
    close: 103,
    high: 105,
    low: 99,
    volume: 23,
    openInterest: 52,
  });
  expect(daily).toEqual(before);
});

it("aggregates calendar years without manufacturing unavailable history", () => {
  const candles = aggregateCalendarCandles(daily, "年K");
  expect(candles.map((candle) => candle.label.slice(0, 10))).toEqual([
    "2023/01/01",
    "2024/01/01",
    "2025/01/01",
  ]);
  expect(candles[1]).toMatchObject({
    open: 101,
    close: 104,
    high: 106,
    low: 99,
    volume: 36,
    openInterest: 53,
  });
  expect(aggregateCalendarCandles([], "年K")).toEqual([]);
});

it.each(["月K", "年K"] as const)(
  "%s includes the complete daily archive and stops historical pagination",
  async (period) => {
    const contract = contracts[0];
    const sample = generateCandles(contract, "日K");
    const candles = generateCandles(contract, period);
    expect(candles).toEqual(
      aggregateCalendarCandles([...candleArchive(sample), ...sample], period),
    );
    expect(candles.at(-1)?.close).toBe(contract.price);
    expect(candles.reduce((sum, candle) => sum + candle.volume, 0)).toBe(
      2 * sample.reduce((sum, candle) => sum + candle.volume, 0),
    );
    expect(
      await mockChartHistory(
        contract.id,
        period,
        candles[0].time,
        new AbortController().signal,
      ),
    ).toEqual({ candles: [], hasMore: false });
  },
);
