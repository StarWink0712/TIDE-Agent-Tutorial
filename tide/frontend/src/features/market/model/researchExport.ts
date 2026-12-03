import type { DataPacket } from "../../../shared/lib/readResource";
import type { FuturesDataset, FuturesQuery } from "../api/futures";
import type { Candle } from "../api/types";
import { alignTermStructure, type calculateSpread } from "./futuresResearch";

function metadata(packet: DataPacket<FuturesDataset>) {
  const data = packet.data;
  return {
    schema: "tide.research-snapshot.v1",
    kind: data.kind,
    source: data.source,
    unit: data.unit || null,
    coverage: {
      start: data.coverage.start || null,
      end: data.coverage.end || null,
    },
    availability: data.availability,
    sourceUpdatedAt: packet.updatedAt,
    retrievedAt: data.retrievedAt ?? null,
    partial: packet.partial ?? null,
    freshness: packet.freshness ?? null,
  };
}

export function exportRankingSnapshot(
  query: Extract<FuturesQuery, { kind: "ranking" }>,
  packet: DataPacket<FuturesDataset>,
) {
  if (packet.data.kind !== "ranking") throw new Error("排名结果不匹配。");
  return {
    ...metadata(packet),
    query: { symbol: query.symbol, day: query.day, metric: query.metric },
    scope: packet.data.scope,
    rows: packet.data.rows.map(({ rank, member, quantity, change }) => ({
      rank,
      member,
      quantity,
      change,
    })),
  };
}

export function exportTermSnapshot(
  query: Extract<FuturesQuery, { kind: "term" }>,
  packet: DataPacket<FuturesDataset>,
) {
  const data = packet.data;
  if (data.kind !== "term") throw new Error("期限结构结果不匹配。");
  return {
    ...metadata(packet),
    query: { product: query.product, basis: query.basis, at: query.at },
    observedAt: data.observedAt ?? null,
    rows: alignTermStructure(
      data.rows,
      query.at,
      data.unit,
      data.observedAt,
    ).map((row) => ({
      symbol: row.symbol,
      code: row.code,
      expiry: row.expiry || null,
      unit: row.unit || null,
      price: row.price,
      curvePrice: row.value,
      sourceAt: row.at,
      observedAt: row.observedAt ?? null,
      exclusionReason: row.reason || null,
    })),
  };
}

function exportCandle(candle: Candle) {
  const finite = (value: number) => (Number.isFinite(value) ? value : null);
  return {
    time: new Date(candle.time).toISOString(),
    timeNs: candle.timeNs ?? null,
    open: finite(candle.open),
    high: finite(candle.high),
    low: finite(candle.low),
    close: finite(candle.close),
    volume: finite(candle.volume),
    openInterest: finite(candle.openInterest),
    closed: candle.closed ?? null,
  };
}

export function exportSpreadSnapshot(
  query: Extract<FuturesQuery, { kind: "spread" }>,
  packet: DataPacket<FuturesDataset>,
  rows: ReturnType<typeof calculateSpread>,
) {
  if (packet.data.kind !== "spread") throw new Error("价差结果不匹配。");
  return {
    ...metadata(packet),
    query: { a: query.a, b: query.b, period: query.period, count: query.count },
    formula: "A - B",
    rows: rows.map((row) => ({
      time: new Date(row.time).toISOString(),
      a: exportCandle(row.left),
      b: exportCandle(row.right),
      value: row.value,
    })),
  };
}
