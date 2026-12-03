import { describe, expect, it } from "vitest";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { parseNaturalFilter } from "./naturalFilter";
import { initialMarketFilters } from "./filters";
import { selectMarketContracts } from "./selectors.js";
import { alignMarketSeries, summarizeWatchlist } from "./seriesAnalysis";

const parse = (text: string) =>
  parseNaturalFilter(text, mockMarketData.groups, mockMarketData.exchanges);
describe("natural language rule preview", () => {
  it("parses explicit positive conditions and filters against quote fields", () => {
    const result = parse("自选里今天上涨且持仓增加的合约");
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.filters).toMatchObject({
      onlyFavorites: true,
      smart: { priceDirection: "up", positionDirection: "increase" },
    });
    const actual = selectMarketContracts(
      mockMarketData.contracts,
      result.filters,
      mockMarketData.initialFavorites,
    );
    expect(actual).toEqual(
      mockMarketData.contracts
        .filter(
          (item) =>
            item.isMain &&
            mockMarketData.initialFavorites.includes(item.id) &&
            item.change > 0 &&
            item.positionChange > 0,
        )
        .sort((a, b) => b.change - a.change),
    );
  });
  it("handles numeric units, category matching and sort direction", () => {
    const result = parse(
      "新能源月份合约，涨跌幅大于-1%，成交量大于2.5万手，按持仓量升序",
    );
    expect(result).toMatchObject({
      ok: true,
      filters: {
        group: "新能源",
        kind: "future",
        sortKey: "positionValue",
        direction: "asc",
        smart: { minChange: -1, minVolume: 25000 },
      },
    });
  });
  it.each([
    "不要上涨的合约",
    "上涨或者下跌",
    "金属里未来必涨的合约",
    "涨跌幅小于1%",
    "自选全市场",
    "上涨且下跌",
    "上期所大商所",
    "主力全部月份",
    "",
  ])("rejects unsupported or contradictory input: %s", (text) => {
    expect(parse(text).ok).toBe(false);
  });
  it("uses strict thresholds and does not mutate defaults", () => {
    const contract = mockMarketData.contracts[0];
    expect(
      selectMarketContracts(
        [contract],
        {
          ...initialMarketFilters,
          smart: { ...initialMarketFilters.smart, minChange: contract.change },
        },
        [],
      ),
    ).toHaveLength(0);
    parse("上涨的合约");
    expect(initialMarketFilters.smart.priceDirection).toBe("any");
  });
});

describe("aligned comparison and watchlist digest", () => {
  it("compares only shared timestamps and copies the selected data", () => {
    const contracts = mockMarketData.contracts.slice(0, 2);
    const data = {
      ...mockMarketData,
      getCandles: (contract: (typeof contracts)[number], period: string) =>
        mockMarketData
          .getCandles(contract, period)
          .slice(
            contract.id === contracts[0].id ? 0 : 4,
            contract.id === contracts[0].id ? 88 : 90,
          ),
    };
    const result = alignMarketSeries(data, contracts, "日K", 20);
    expect(result.times).toHaveLength(20);
    expect(result.rows[0].candles.map((candle) => candle.time)).toEqual(
      result.rows[1].candles.map((candle) => candle.time),
    );
    expect(result.rows[0].contract).not.toBe(contracts[0]);
    expect(result.times.at(-1)).toBe(
      mockMarketData.getCandles(contracts[0], "日K")[87].time,
    );
  });
  it("reports missing intersections without filling or silently dropping contracts", () => {
    expect(() => alignMarketSeries(mockMarketData, [], "日K", 20)).toThrow(
      "请先选择",
    );
    expect(() =>
      alignMarketSeries(
        { ...mockMarketData, getCandles: () => [] },
        mockMarketData.contracts.slice(0, 2),
        "日K",
        20,
      ),
    ).toThrow("不足 2 根");
  });
  it("derives the digest from period returns rather than daily quote ranking", () => {
    const contracts = mockMarketData.contracts.slice(0, 3);
    const result = alignMarketSeries(mockMarketData, contracts, "日K", 20);
    const summary = summarizeWatchlist(result);
    expect(summary.up + summary.down + summary.flat + summary.unavailable).toBe(
      3,
    );
    expect(result.rows[0].stats.changePercent).not.toBe(contracts[0].change);
    expect(
      summary.changed.map((row) => Math.abs(row.stats.changePercent ?? 0)),
    ).toEqual(
      result.rows
        .map((row) => Math.abs(row.stats.changePercent ?? 0))
        .sort((a, b) => b - a),
    );
  });
});
