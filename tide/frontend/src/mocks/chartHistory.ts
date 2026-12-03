import { contracts, generateCandles } from "./market.js";
import type { HistoryLoader } from "../features/charts/model/ChartHistory";
import { candleArchive } from "./candleArchive";

export const mockChartHistory: HistoryLoader = async (
  symbol,
  period,
  before,
  signal,
) => {
  signal.throwIfAborted();
  // Calendar snapshots already include all available daily history.
  if (period === "月K" || period === "年K")
    return { candles: [], hasMore: false };
  const contract = contracts.find((item) => item.id === symbol);
  if (!contract) return { candles: [], hasMore: false };
  const sample = generateCandles(contract, period);
  const archive = candleArchive(sample);
  const available = archive.filter((candle) => candle.time < before);
  return { candles: available.slice(-45), hasMore: available.length > 45 };
};
