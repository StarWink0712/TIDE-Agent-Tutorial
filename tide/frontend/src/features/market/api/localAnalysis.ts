import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { barPeriod, parseBars } from "../../charts/api/bars";
import type { AlignedMarketSeries } from "../model/seriesAnalysis";
import type { AnalysisLoader } from "./AnalysisContext";
import type { MarketContract } from "./types";

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("统计数值无效。");
  return value;
}
function nullableNumber(value: unknown): number | null {
  return value === null ? null : number(value);
}
export function parseComparison(
  value: unknown,
  contracts: MarketContract[],
  period: string,
): AlignedMarketSeries {
  if (
    !isRecord(value) ||
    value.method !== "aligned-close-v1" ||
    value.period !== barPeriod(period) ||
    !Array.isArray(value.times) ||
    value.times.length < 2 ||
    !Array.isArray(value.rows) ||
    value.rows.length !== contracts.length
  )
    throw new Error("合约对比响应无效。");
  let previous = -Infinity;
  const times = value.times.map((stamp) => {
    if (
      typeof stamp !== "string" ||
      !Number.isFinite(Date.parse(stamp)) ||
      Date.parse(stamp) <= previous
    )
      throw new Error("对比时间顺序无效。");
    previous = Date.parse(stamp);
    return previous;
  });
  const rows = value.rows.map((row, index) => {
    if (!isRecord(row) || !isRecord(row.statistics))
      throw new Error("对比统计无效。");
    const packet = parseBars(row.bars, contracts[index].id, period);
    if (
      !packet ||
      packet.data.length !== times.length ||
      packet.data.some((bar, i) => bar.time !== times[i])
    )
      throw new Error("对比样本未对齐。");
    const candles = packet.data;
    return {
      contract: { ...contracts[index] },
      candles,
      stats: {
        first: candles[0],
        last: candles[candles.length - 1],
        high: number(row.statistics.high),
        low: number(row.statistics.low),
        changePercent: nullableNumber(row.statistics.change_percent),
        amplitude: nullableNumber(row.statistics.amplitude),
        volume: nullableNumber(row.statistics.volume) ?? Number.NaN,
        positionChange:
          nullableNumber(row.statistics.position_change) ?? Number.NaN,
      },
    };
  });
  return { period, times, rows };
}

export const localAnalysisLoader: AnalysisLoader = async (
  contracts,
  period,
  count,
  signal,
) =>
  parseComparison(
    await requestJson("/api/v1/analytics/comparisons", {
      method: "POST",
      signal,
      body: JSON.stringify({
        symbols: contracts.map(({ id }) => id),
        period: barPeriod(period),
        count,
      }),
    }),
    contracts,
    period,
  );
