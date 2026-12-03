import type { Candle } from "../features/market/api/types";
import { calendarPeriodStart } from "../features/charts/model/calendarPeriods";
import { marketTime } from "../shared/lib/formatTime";

export function aggregateCalendarCandles(
  daily: Candle[],
  period: "月K" | "年K",
): Candle[] {
  const candles: Candle[] = [];
  for (const candle of daily) {
    const time = calendarPeriodStart(candle.time, period);
    const previous = candles.at(-1);
    if (previous?.time === time) {
      previous.high = Math.max(previous.high, candle.high);
      previous.low = Math.min(previous.low, candle.low);
      previous.close = candle.close;
      previous.volume += candle.volume;
      previous.openInterest = candle.openInterest;
    } else {
      candles.push({ ...candle, time, label: marketTime(time) });
    }
  }
  return candles;
}
