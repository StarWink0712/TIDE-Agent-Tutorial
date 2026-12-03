import { expect, test } from "vitest";
import { analyzeHistory, reviewExport, type AccountHistory } from "./review";
import { mockAccountHistory } from "../../../mocks/tradingHistory";
import { mockTradingPreview } from "../../../mocks/trading";
import {
  markBarIndex,
  type AccountMark,
} from "../../charts/model/accountMarks";

const scope = { start: "2026-11-24", end: "2026-11-30", product: "" };
const sample = (): AccountHistory => ({
  ...structuredClone(mockAccountHistory),
  coverage: { start: "2026-11-24", end: "2026-11-25" },
  expectedDays: ["2026-11-24", "2026-11-25"],
  days: [
    {
      day: "2026-11-24",
      openAt: "2026-11-24T09:00:00+08:00",
      closeAt: "2026-11-24T15:00:00+08:00",
      opening: 100,
      closing: 220,
      deposit: 100,
      withdraw: 0,
      commission: 1,
      realized: 21,
      holdingChange: 0,
      products: null,
      flows: [
        {
          at: "2026-11-24T12:00:00+08:00",
          amount: 100,
          before: 110,
          after: 210,
        },
      ],
    },
    {
      day: "2026-11-25",
      openAt: "2026-11-25T09:00:00+08:00",
      closeAt: "2026-11-25T15:00:00+08:00",
      opening: 220,
      closing: 144,
      deposit: 0,
      withdraw: 40,
      commission: 1,
      realized: -35,
      holdingChange: 0,
      products: null,
      flows: [
        {
          at: "2026-11-25T12:00:00+08:00",
          amount: -40,
          before: 200,
          after: 160,
        },
      ],
    },
  ],
});
const short = { ...scope, end: "2026-11-25" };
test("cashflow-adjusted net profit, geometric TWR and NAV drawdown match hand calculations", () => {
  const result = analyzeHistory(sample(), short);
  expect(result.net).toBe(-16);
  expect(result.commission).toBe(2);
  expect(result.returnRate).toBeCloseTo(
    1.1 * (220 / 210) * (200 / 220) * (144 / 160) - 1,
  );
  expect(result.drawdown).toBeCloseTo(1 - (200 / 220) * 0.9);
  expect(result.nav).toHaveLength(5);
  expect(result.gaps).toEqual([]);
});
test("missing flow valuations retain known equity and net profit but hide return and drawdown", () => {
  const history = sample();
  history.days[0].flows = null;
  const result = analyzeHistory(history, short);
  expect(result.net).toBe(-16);
  expect(result.points[0].value).toBe(220);
  expect(result.returnRate).toBeNull();
  expect(result.drawdown).toBeNull();
  expect(result.reason).toContain("现金流");
});
test("missing days and unknown cashflow totals never produce precise partial totals", () => {
  const history = sample();
  history.days.pop();
  expect(analyzeHistory(history, short).net).toBeNull();
  expect(analyzeHistory(history, short).returnRate).toBeNull();
  expect(analyzeHistory(history, short).points[1].value).toBeNull();
  history.days[0].deposit = null;
  expect(
    analyzeHistory(history, { ...short, end: short.start }).net,
  ).toBeNull();
  expect(analyzeHistory(sample(), scope).net).toBeNull();
});
test("invalid flow reconciliation, sequence or equity continuity suppress return", () => {
  for (const alter of [
    (h: AccountHistory) => {
      if (h.days[0].flows) h.days[0].flows[0].after = 211;
    },
    (h: AccountHistory) => {
      h.days[0].deposit = 99;
    },
    (h: AccountHistory) => {
      if (h.days[0].flows) h.days[0].flows[0].at = h.days[0].closeAt;
    },
    (h: AccountHistory) => {
      h.days[1].opening = 221;
    },
  ]) {
    const history = sample();
    alter(history);
    expect(analyzeHistory(history, short).returnRate).toBeNull();
  }
});
test("sample totals reconcile and product selection uses supplied allocations", () => {
  const all = analyzeHistory(mockAccountHistory, scope);
  expect(all.net).toBe(1820);
  expect(all.gaps).toEqual([]);
  expect(all.products.reduce((sum, item) => sum + item.net, 0)).toBeCloseTo(
    all.net!,
  );
  expect(
    all.trades.reduce((sum, item) => sum + (item.commission || 0), 0),
  ).toBe(all.commission);
  const copper = analyzeHistory(mockAccountHistory, {
    ...scope,
    product: "cu",
  });
  expect(copper.net).toBeCloseTo(1092);
  expect(copper.returnRate).toBeNull();
  expect(copper.rows.every((row) => row.closing === null)).toBe(true);
  expect(copper.trades.every((trade) => trade.product === "cu")).toBe(true);
});
test("exports only selected account/range fields with masking and notes opt-in", () => {
  const notes = {
    preview: { "T-002": "只在选择后导出" },
    other: { "T-002": "别的账户" },
  };
  const range = { ...scope, start: "2026-11-30", product: "cu" };
  const payload = reviewExport(
    mockTradingPreview.account,
    mockAccountHistory,
    range,
    notes,
    { days: false, trades: true, notes: false, masked: true },
  );
  expect(payload.account).toBe("•••• 0001");
  expect(payload.trades).toHaveLength(1);
  expect(payload.days).toBeUndefined();
  expect(JSON.stringify(payload)).not.toContain("只在选择");
  expect(JSON.stringify(payload)).not.toContain("accountId");
  expect(
    reviewExport(mockTradingPreview.account, mockAccountHistory, range, notes, {
      days: false,
      trades: true,
      notes: true,
      masked: false,
    }).trades?.[0].note,
  ).toBe("只在选择后导出");
});
test("trade marks locate containing bars without bridging gaps or inventing weekly placement", () => {
  const time = Date.parse("2026-11-30T10:12:09+08:00");
  const mark: AccountMark = {
    id: "t",
    kind: "trade",
    direction: "BUY",
    price: 1,
    label: "t",
    time,
    tradingDay: "2026-11-30",
  };
  const times = [
    Date.parse("2026-11-30T10:10:00+08:00"),
    Date.parse("2026-11-30T10:20:00+08:00"),
  ];
  expect(markBarIndex(mark, times, "5分钟")).toBe(0);
  expect(markBarIndex({ ...mark, time: time + 300000 }, times, "5分钟")).toBe(
    -1,
  );
  expect(markBarIndex(mark, times, "周K")).toBe(-1);
  expect(
    markBarIndex(mark, [Date.parse("2026-11-30T15:00:00+08:00")], "日K"),
  ).toBe(0);
});
