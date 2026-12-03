export interface AccountMark {
  id: string;
  kind: "position" | "order" | "trade";
  price: number;
  label: string;
  direction: "BUY" | "SELL";
  time?: number;
  tradingDay?: string;
}
const day = (time: number) =>
  new Date(time + 8 * 3600000).toISOString().slice(0, 10);
export function markBarIndex(
  mark: AccountMark,
  times: number[],
  period: string,
) {
  if (mark.kind !== "trade") return times.length ? 0 : -1;
  if (period === "日K")
    return times.findIndex((time) => day(time) === mark.tradingDay);
  // Weekly bars need explicit session boundaries from the history source.
  if (period === "周K" || mark.time === undefined) return -1;
  const duration = {
    分时: 60000,
    "5分钟": 300000,
    "15分钟": 900000,
    "1小时": 3600000,
  }[period];
  if (!duration) return -1;
  const tradeTime = mark.time;
  return times.findIndex(
    (time, index) =>
      tradeTime >= time &&
      tradeTime < Math.min(time + duration, times[index + 1] ?? Infinity),
  );
}
