import { expect, it } from "vitest";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { mockFuturesData } from "../../../mocks/futuresData";
import {
  alignTermStructure,
  calculateSpread,
  shiftMonth,
  validDate,
} from "./futuresResearch";
import { defaultMarketConfig, parseMarketConfig } from "./workspaceConfig";
import {
  exportBackup,
  inspectBackup,
  omitUnknownSymbols,
  workspaceDefaults,
} from "../../../app/workspaceConfig";

const a = mockMarketData.contracts.find((item) => item.id === "SHFE.cu2701")!;
const b = mockMarketData.contracts.find((item) => item.id === "SHFE.cu2702")!;
const candle = (time: number, close: number) => ({
  time,
  label: String(time),
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
  openInterest: 1,
});
it("aligns common timestamps before slicing, preserves zero and negative spreads, and reverses both legs", () => {
  const left = [candle(3, 100), candle(1, 0), candle(2, 90), candle(4, NaN)];
  const right = [candle(2, 100), candle(1, 0), candle(4, 10)];
  const rows = calculateSpread(a, b, left, right, 20);
  expect(rows.map(({ time, value }) => [time, value])).toEqual([
    [1, 0],
    [2, -10],
  ]);
  const reversed = calculateSpread(b, a, right, left, 20);
  expect(reversed.map((row) => row.value)).toEqual([0, 10]);
  rows[0].left.close = 999;
  expect(left[1].close).toBe(0);
  expect(left.map((row) => row.time)).toEqual([3, 1, 2, 4]);
});
it("rejects equal legs, continuous series, incompatible products and units, and insufficient common points", () => {
  const values = [candle(1, 1), candle(2, 2)];
  expect(() => calculateSpread(a, a, values, values, 0)).toThrow(/不同/);
  expect(() =>
    calculateSpread(a, { ...b, kind: "continuous" }, values, values, 0),
  ).toThrow(/月份/);
  expect(() =>
    calculateSpread(a, { ...b, productKey: "DCE.m" }, values, values, 0),
  ).toThrow(/同一品种/);
  expect(() =>
    calculateSpread(a, { ...b, unit: "元/克" }, values, values, 0),
  ).toThrow(/单位/);
  expect(() =>
    calculateSpread(a, b, values, [candle(2, 1), candle(3, 2)], 20),
  ).toThrow(/不足/);
});
it("sorts term months by expiry without replacing missing, stale or differently denominated prices", () => {
  const row = {
    symbol: "a",
    code: "a",
    expiry: "2027-02-15",
    price: 0,
    at: "2026-11-30T06:55:00Z",
    unit: "元/吨",
  };
  const rows = alignTermStructure(
    [
      row,
      { ...row, symbol: "b", expiry: "2027-01-15", price: null },
      { ...row, symbol: "c", expiry: "2027-03-15", at: "2026-11-30T06:54:00Z" },
      { ...row, symbol: "d", unit: "元/克" },
    ],
    "2026-11-30T14:55:00+08:00",
    "元/吨",
  );
  expect(rows[0]).toMatchObject({
    symbol: "b",
    value: null,
    reason: "未取得价格",
  });
  expect(rows.find((item) => item.symbol === "a")?.value).toBe(0);
  expect(rows.find((item) => item.symbol === "c")?.reason).toBe("时点不一致");
  expect(rows.find((item) => item.symbol === "d")?.reason).toBe(
    "报价单位不一致",
  );
});
it("adds spread presets to old backups, rejects invalid configurations and prunes missing legs", () => {
  const config = defaultMarketConfig([]);
  expect(parseMarketConfig({ ...config, spreads: undefined }).spreads).toEqual(
    [],
  );
  const preset = {
    id: "one",
    name: "铜跨期",
    a: a.id,
    b: b.id,
    period: "日K",
    count: 20,
  };
  expect(() =>
    parseMarketConfig({ ...config, spreads: [{ ...preset, b: a.id }] }),
  ).toThrow();
  expect(() =>
    parseMarketConfig({ ...config, spreads: [preset, preset] }),
  ).toThrow(/重复/);
  const sections = workspaceDefaults([]);
  sections.market.spreads = [preset];
  const backup = exportBackup({
    ...sections,
    market: { ...sections.market, candles: [{ secret: "data" }] },
  });
  expect(backup).not.toContain("candles");
  const preview = inspectBackup(backup, [a.id]);
  expect(preview.unknownSymbols).toEqual([b.id]);
  expect(omitUnknownSymbols(preview.sections, [a.id]).market.spreads).toEqual(
    [],
  );
  expect(preview.sections.market.spreads).toHaveLength(1);
  expect(() =>
    inspectBackup(backup, [a.id, b.id], [a, { ...b, unit: "other" }]),
  ).toThrow(/单位/);
});
it("validates dates and moves calendar months across year boundaries", () => {
  expect(validDate("2026-02-30")).toBe(false);
  expect(validDate("2026-11-30")).toBe(true);
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(shiftMonth("2026-01", -1)).toBe("2025-12");
});
it("keeps sample settlement values stable across query ranges and consistent with the term snapshot", async () => {
  const signal = new AbortController().signal;
  const wide = await mockFuturesData.query(
    {
      kind: "settlement",
      symbol: a.id,
      start: "2026-11-01",
      end: "2026-11-30",
    },
    signal,
  );
  const narrow = await mockFuturesData.query(
    {
      kind: "settlement",
      symbol: a.id,
      start: "2026-11-30",
      end: "2026-11-30",
    },
    signal,
  );
  const term = await mockFuturesData.query(
    {
      kind: "term",
      product: a.productKey,
      basis: "settlement",
      at: "2026-11-30",
    },
    signal,
  );
  if (
    wide.data.kind !== "settlement" ||
    narrow.data.kind !== "settlement" ||
    term.data.kind !== "term"
  )
    throw new Error("Wrong fixture kind");
  expect(narrow.data.rows[0]).toEqual(wide.data.rows.at(-1));
  expect(term.data.rows[0].price).toBe(narrow.data.rows[0].price);
});
it("uses actual night-session timestamps and distinguishes closed, unpublished and uncovered sample data", async () => {
  const signal = new AbortController().signal;
  const calendar = await mockFuturesData.query(
    { kind: "calendar", product: a.productKey, month: "2026-11" },
    signal,
  );
  if (calendar.data.kind !== "calendar") throw new Error("Wrong fixture kind");
  const monday = calendar.data.days.find((day) => day.day === "2026-11-30");
  expect(monday?.sessions[0]).toEqual({
    label: "夜盘",
    start: "2026-11-27T21:00:00+08:00",
    end: "2026-11-28T01:00:00+08:00",
  });
  for (const [day, expected] of [
    ["2026-11-29", "closed"],
    ["2026-12-01", "not-published"],
    ["2026-10-01", "no-coverage"],
  ]) {
    expect(
      (
        await mockFuturesData.query(
          { kind: "ranking", symbol: a.id, day, metric: "long" },
          signal,
        )
      ).data.availability,
    ).toBe(expected);
  }
});
