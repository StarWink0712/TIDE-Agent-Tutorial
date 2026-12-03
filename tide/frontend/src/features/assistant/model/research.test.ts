import { describe, expect, it } from "vitest";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { mockResearchSource } from "../../../mocks/researchSource";
import {
  captureResearchContext,
  researchTime,
  summarizeResearch,
} from "./research";

describe("research snapshots", () => {
  const contract = mockMarketData.contracts[0];
  it("captures an independent contract and the requested trailing samples", () => {
    const input = mockMarketData.getCandles(contract, "日K");
    const snapshot = captureResearchContext(contract, "日K", input, 20);
    expect(snapshot.candles).toHaveLength(20);
    expect(snapshot.candles[0]).toEqual(input[70]);
    expect(snapshot.contract).not.toBe(contract);
    input[70].close = 0;
    expect(snapshot.candles[0].close).not.toBe(0);
    expect(
      captureResearchContext(contract, "日K", input, 0).candles,
    ).toHaveLength(90);
  });
  it("uses first/last closes and positions, but sums candle volumes", () => {
    const candles = mockMarketData.getCandles(contract, "日K").slice(0, 2);
    candles[0] = {
      ...candles[0],
      close: 100,
      high: 110,
      low: 95,
      volume: 10,
      openInterest: 200,
    };
    candles[1] = {
      ...candles[1],
      close: 105,
      high: 112,
      low: 99,
      volume: 20,
      openInterest: 190,
    };
    const context = captureResearchContext(contract, "日K", candles);
    const summary = summarizeResearch(context);
    expect(summary.changePercent).toBeCloseTo(5);
    expect(summary).toMatchObject({
      high: 112,
      low: 95,
      volume: 30,
      positionChange: -10,
    });
    const report = mockResearchSource.analyze(context);
    expect(report.metrics[0].value).toBe("+5.00%");
    expect(report.evidence[0]).toMatchObject({
      startTime: candles[0].time,
      endTime: candles[1].time,
    });
    expect(mockResearchSource.followUp(context, "calculation")).toContain(
      "不是行情列表",
    );
    expect(mockResearchSource.followUp(context, "participation")).toContain(
      "30 手",
    );
  });
  it("rejects insufficient samples and does not invent a zero-base return", () => {
    const candles = mockMarketData.getCandles(contract, "日K");
    expect(() =>
      summarizeResearch(captureResearchContext(contract, "日K", [])),
    ).toThrow("至少需要 2 根");
    const context = captureResearchContext(
      contract,
      "日K",
      candles.slice(0, 2),
    );
    context.candles[0].close = 0;
    expect(mockResearchSource.analyze(context).metrics[0].value).toBe(
      "不可计算",
    );
  });
  it("labels continuous series and uses Shanghai timestamps", () => {
    const context = captureResearchContext(
      { ...contract, kind: "continuous" },
      "日K",
      mockMarketData.getCandles(contract, "日K"),
    );
    expect(mockResearchSource.analyze(context).missing).toContain("换月影响");
    expect(researchTime(Date.UTC(2026, 10, 30, 6, 55))).toContain("14:55");
  });
});
