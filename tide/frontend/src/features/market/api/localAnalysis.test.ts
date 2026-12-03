import { expect, it } from "vitest";
import { parseComparison } from "./localAnalysis";
import { mockMarketData } from "../../../mocks/marketDataSource";

it("maps backend comparison values and rejects reordered or unaligned samples", () => {
  const contract = mockMarketData.contracts[0];
  const times = ["2026-11-27T00:00:00+08:00", "2026-11-30T00:00:00+08:00"];
  const row = {
    bars: {
      symbol: contract.id,
      period: "1d",
      status: "ready",
      source_time: times[1],
      partial: true,
      has_more: false,
      history_limit_reached: false,
      items: times.map((time, index) => ({
        time,
        time_ns: String(Date.parse(time) * 1e6),
        open: 100,
        high: 101,
        low: 99,
        close: 100 + index,
        volume: null,
        open_interest: null,
        closed: null,
      })),
    },
    statistics: {
      high: 101,
      low: 99,
      change_percent: 1,
      amplitude: 2,
      volume: null,
      position_change: null,
    },
  };
  const wire = { period: "1d", method: "aligned-close-v1", times, rows: [row] };
  const result = parseComparison(wire, [contract], "日K");
  expect(result.rows[0].stats.changePercent).toBe(1);
  expect(Number.isNaN(result.rows[0].stats.volume)).toBe(true);
  expect(() =>
    parseComparison(
      { ...wire, times: [...times].reverse() },
      [contract],
      "日K",
    ),
  ).toThrow();
  expect(() =>
    parseComparison(wire, [{ ...contract, id: "other" }], "日K"),
  ).toThrow();
});
