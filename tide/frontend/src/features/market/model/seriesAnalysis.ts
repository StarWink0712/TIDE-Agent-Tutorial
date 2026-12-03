import type { Candle, MarketContract, MarketDataSource } from "../api/types";

export function summarizeCandles(candles: Candle[]) {
  if (candles.length < 2)
    throw new Error("至少需要 2 根行情样本才能生成分析。");
  const first = candles[0];
  const last = candles[candles.length - 1];
  const high = Math.max(...candles.map((candle) => candle.high));
  const low = Math.min(...candles.map((candle) => candle.low));
  return {
    first,
    last,
    high,
    low,
    changePercent:
      first.close === 0
        ? null
        : ((last.close - first.close) / first.close) * 100,
    amplitude: first.close === 0 ? null : ((high - low) / first.close) * 100,
    volume: candles.reduce((sum, candle) => sum + candle.volume, 0),
    positionChange: last.openInterest - first.openInterest,
  };
}

export function alignMarketSeries(
  source: MarketDataSource,
  contracts: MarketContract[],
  period: string,
  count: number,
) {
  if (!contracts.length) throw new Error("请先选择合约。");
  const series = contracts.map((contract) =>
    source.getCandles(contract, period),
  );
  const available = series.map(
    (candles) => new Set(candles.map((candle) => candle.time)),
  );
  const common = [...new Set(series[0].map((candle) => candle.time))]
    .filter((time) => available.every((times) => times.has(time)))
    .sort((a, b) => a - b);
  const times = count === 0 ? common : common.slice(-count);
  if (times.length < 2)
    throw new Error(
      "共同时间范围内不足 2 根样本，无法比较。请调整合约或周期。",
    );
  const rows = contracts.map((contract, index) => {
    const byTime = new Map(
      series[index].map((candle) => [candle.time, candle]),
    );
    const candles = times.map((time) => {
      const candle = byTime.get(time);
      if (!candle) throw new Error("对齐时间对应的行情样本缺失。");
      return { ...candle };
    });
    return {
      contract: { ...contract },
      candles,
      stats: summarizeCandles(candles),
    };
  });
  return { period, times, rows };
}

export type AlignedMarketSeries = ReturnType<typeof alignMarketSeries>;

export function summarizeWatchlist(result: AlignedMarketSeries) {
  const counts = { up: 0, down: 0, flat: 0, unavailable: 0 };
  for (const { stats } of result.rows) {
    if (stats.changePercent === null) counts.unavailable++;
    else if (stats.changePercent > 0) counts.up++;
    else if (stats.changePercent < 0) counts.down++;
    else counts.flat++;
  }
  const changed = [...result.rows]
    .filter((row) => row.stats.changePercent !== null)
    .sort(
      (a, b) =>
        Math.abs(b.stats.changePercent ?? 0) -
        Math.abs(a.stats.changePercent ?? 0),
    );
  return { ...counts, changed: changed.slice(0, 3) };
}
