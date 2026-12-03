import { describe, expect, it } from "vitest";
import { localFuturesData, parseDailyResearch } from "./localFutures";
import { spreadEligibility } from "../model/futuresResearch";
import { mockMarketData } from "../../../mocks/marketDataSource";

const query = {
  kind: "settlement" as const,
  symbol: "SHFE.cu2701",
  start: "2026-11-01",
  end: "2026-11-30",
};
const wire = {
  ...query,
  source: "TqSdk",
  unit: null,
  received_at: "2026-12-01T01:00:00Z",
  coverage_start: "2026-11-30",
  coverage_end: "2026-11-30",
  availability: "available",
  rows: [{ day: "2026-11-30", price: null }],
};

describe("daily research adapter", () => {
  it("keeps missing values and does not invent units or publication time", () => {
    const result = parseDailyResearch(wire, query);
    expect(result.data.unit).toBe("");
    expect(result.updatedAt).toBeNull();
    expect(result.data.retrievedAt).toBe(wire.received_at);
    expect(result.data).toMatchObject({
      rows: [{ day: "2026-11-30", price: null }],
    });
    expect(result.partial).toBe(true);
    expect(() =>
      parseDailyResearch(
        { ...wire, rows: [{ day: "2026-12-01", price: 10 }] },
        query,
      ),
    ).toThrow();
    expect(() =>
      parseDailyResearch({ ...wire, symbol: "other" }, query),
    ).toThrow();
  });
  it("rejects a mismatched ranking metric", () => {
    const ranking = {
      kind: "ranking" as const,
      symbol: query.symbol,
      day: "2026-11-30",
      metric: "volume" as const,
    };
    expect(() =>
      parseDailyResearch(
        {
          ...wire,
          ...ranking,
          metric: "long",
          scope: "合约会员排名",
          rows: [],
        },
        ranking,
      ),
    ).toThrow("口径");
  });
  it("does not calculate a spread when both quote units are unknown", () => {
    const contract = mockMarketData.contracts[0];
    expect(
      spreadEligibility(
        { ...contract, kind: "future", unit: "" },
        { ...contract, id: "other", kind: "future", unit: "" },
      ),
    ).toContain("报价单位");
  });
  it("does not fall back to fixtures for an unconnected query", async () => {
    await expect(
      localFuturesData.query(
        {
          kind: "term",
          product: "SHFE.cu",
          basis: "last",
          at: "2026-11-30T15:00:00+08:00",
        },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: "NOT_SUPPORTED" });
  });
});
