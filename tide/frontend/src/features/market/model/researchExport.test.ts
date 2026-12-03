import { expect, it } from "vitest";
import {
  exportRankingSnapshot,
  exportSpreadSnapshot,
  exportTermSnapshot,
} from "./researchExport";
import { mockFuturesData } from "../../../mocks/futuresData";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { calculateSpread } from "./futuresResearch";
import type { DataPacket } from "../../../shared/lib/readResource";
import type { FuturesDataset } from "../api/futures";

it("exports only ranking snapshot fields and preserves date, metric and null changes", async () => {
  const query = {
    kind: "ranking",
    symbol: "SHFE.cu2701",
    day: "2026-11-30",
    metric: "long",
  } as const;
  const packet = await mockFuturesData.query(
    query,
    new AbortController().signal,
  );
  if (packet.data.kind !== "ranking") throw new Error("wrong result");
  Object.assign(packet, { token: "not-exported" });
  Object.assign(packet.data, { account: "not-exported" });
  Object.assign(packet.data.rows[0], { secret: "not-exported" });
  const result = exportRankingSnapshot(query, packet);
  expect(result.query).toEqual({
    symbol: query.symbol,
    day: query.day,
    metric: "long",
  });
  expect(result.rows.some((row) => row.change === null)).toBe(true);
  expect(JSON.stringify(result)).not.toContain("not-exported");
});

it("keeps original term prices, exclusion reasons and source times distinct from capture time", () => {
  const at = "2026-12-02T10:00:00+08:00";
  const packet: DataPacket<FuturesDataset> = {
    updatedAt: null,
    partial: true,
    data: {
      kind: "term",
      source: "TqSdk",
      unit: "元/吨",
      availability: "available",
      retrievedAt: at,
      observedAt: at,
      coverage: { start: "2027-01-15", end: "2027-02-15" },
      rows: [
        {
          symbol: "SHFE.cu2701",
          code: "cu2701",
          expiry: "2027-01-15",
          price: -10,
          unit: "元/吨",
          at: "2026-12-02T09:59:59+08:00",
          observedAt: at,
        },
        {
          symbol: "SHFE.cu2702",
          code: "cu2702",
          expiry: "2027-02-15",
          price: 50,
          unit: "元/吨",
          at: "2026-12-02T09:00:00+08:00",
          observedAt: at,
          exclusionReason: "报价已过期",
        },
      ],
    },
  };
  const result = exportTermSnapshot(
    { kind: "term", product: "SHFE.cu", basis: "last", at: "latest" },
    packet,
  );
  expect(result.sourceUpdatedAt).toBeNull();
  expect(result.observedAt).toBe(at);
  expect(result.rows[0]).toMatchObject({
    price: -10,
    curvePrice: -10,
    sourceAt: "2026-12-02T09:59:59+08:00",
  });
  expect(result.rows[1]).toMatchObject({
    price: 50,
    curvePrice: null,
    exclusionReason: "报价已过期",
  });
});

it("exports displayed spread samples in leg order, retains null inputs and excludes attached fields", async () => {
  const query = {
    kind: "spread",
    a: "SHFE.cu2702",
    b: "SHFE.cu2701",
    period: "日K",
    count: 20,
  } as const;
  const packet = await mockFuturesData.query(
    query,
    new AbortController().signal,
  );
  if (packet.data.kind !== "spread") throw new Error("wrong result");
  const a = mockMarketData.contracts.find((item) => item.id === query.a)!;
  const b = mockMarketData.contracts.find((item) => item.id === query.b)!;
  const rows = calculateSpread(a, b, packet.data.a, packet.data.b, query.count);
  rows[0].left.volume = Number.NaN;
  Object.assign(rows[0].left, { account: "not-exported" });
  const result = exportSpreadSnapshot(query, packet, rows);
  expect(result.query).toEqual({
    a: query.a,
    b: query.b,
    period: query.period,
    count: 20,
  });
  expect(result.rows).toHaveLength(rows.length);
  expect(result.rows[0].a.volume).toBeNull();
  expect(result.rows[0].value).toBe(rows[0].value);
  expect(JSON.stringify(result)).not.toContain("not-exported");
});
