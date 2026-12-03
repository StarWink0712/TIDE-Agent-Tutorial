import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { ReadFailure, type DataPacket } from "../../../shared/lib/readResource";
import type { Candle } from "../../market/api/types";
import type { HistoryLoader } from "../model/ChartHistory";
import type { CandleLoader } from "../model/CandleResource";

const wirePeriods: Record<string, string> = {
  分时: "1m",
  "5分钟": "5m",
  "15分钟": "15m",
  "1小时": "1h",
  日K: "1d",
  周K: "1w",
  月K: "1mo",
  年K: "1y",
};
export function barPeriod(period: string): string {
  const value = wirePeriods[period];
  if (!value) throw new Error("未知图表周期。");
  return value;
}
function nullableNumber(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("K 线数值无效。");
  return value;
}

export interface BarPacket extends DataPacket<Candle[]> {
  hasMore: boolean;
  historyLimitReached: boolean;
}
export function parseBars(
  value: unknown,
  symbol: string,
  period: string,
): BarPacket | null {
  if (
    !isRecord(value) ||
    value.symbol !== symbol ||
    value.period !== barPeriod(period) ||
    !Array.isArray(value.items) ||
    typeof value.has_more !== "boolean" ||
    typeof value.history_limit_reached !== "boolean" ||
    typeof value.partial !== "boolean" ||
    (value.status !== "ready" && value.status !== "waiting")
  )
    throw new Error("K 线响应无效。");
  if (value.status === "waiting") return null;
  if (
    value.source_time !== null &&
    (typeof value.source_time !== "string" ||
      !Number.isFinite(Date.parse(value.source_time)))
  )
    throw new Error("K 线来源时间无效。");
  let partial = value.partial;
  let previousTime = -Infinity;
  const data: Candle[] = [];
  for (const row of value.items) {
    if (
      !isRecord(row) ||
      typeof row.time !== "string" ||
      !Number.isFinite(Date.parse(row.time)) ||
      typeof row.time_ns !== "string" ||
      !/^\d+$/.test(row.time_ns) ||
      (row.closed !== null && typeof row.closed !== "boolean")
    )
      throw new Error("K 线时间无效。");
    const time = Date.parse(row.time);
    if (time <= previousTime) throw new Error("K 线顺序无效。");
    previousTime = time;
    const open = nullableNumber(row.open),
      high = nullableNumber(row.high),
      low = nullableNumber(row.low),
      close = nullableNumber(row.close);
    const volume = nullableNumber(row.volume),
      openInterest = nullableNumber(row.open_interest);
    if (volume === null || openInterest === null) partial = true;
    if (open === null || high === null || low === null || close === null) {
      partial = true;
      continue;
    }
    data.push({
      time,
      label: row.time,
      open,
      high,
      low,
      close,
      volume: volume ?? Number.NaN,
      openInterest: openInterest ?? Number.NaN,
      closed: row.closed,
      timeNs: row.time_ns,
    });
  }
  return {
    data,
    updatedAt: value.source_time,
    freshness: "fresh",
    partial,
    hasMore: value.has_more,
    historyLimitReached: value.history_limit_reached,
  };
}

export const localCandleLoader: CandleLoader = async (
  contract,
  period,
  signal,
) => {
  const params = new URLSearchParams({
    symbol: contract.id,
    period: barPeriod(period),
    limit: "1000",
  });
  const packet = parseBars(
    await requestJson(`/api/v1/history/bars?${params}`, { signal }),
    contract.id,
    period,
  );
  if (!packet) throw new ReadFailure("TIMEOUT");
  return packet;
};

export const localBarHistory: HistoryLoader = async (
  symbol,
  period,
  before,
  signal,
) => {
  const params = new URLSearchParams({
    symbol,
    period: barPeriod(period),
    limit: "300",
    before: new Date(before).toISOString(),
  });
  try {
    const packet = parseBars(
      await requestJson(`/api/v1/history/bars?${params}`, { signal }),
      symbol,
      period,
    );
    if (!packet) throw new ReadFailure("TIMEOUT");
    return {
      candles: packet.data,
      hasMore: packet.hasMore,
      historyLimitReached: packet.historyLimitReached,
    };
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof ApiError)
      throw new ReadFailure(
        error.status === 401
          ? "AUTH_REQUIRED"
          : error.status === 403
            ? "FORBIDDEN"
            : error.status === 504
              ? "TIMEOUT"
              : "UNAVAILABLE",
      );
    throw error;
  }
};
