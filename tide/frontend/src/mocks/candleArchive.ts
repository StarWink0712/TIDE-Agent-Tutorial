import type { Candle } from "../features/market/api/types";
import { marketTime } from "../shared/lib/formatTime";

// Fixed archive preceding the snapshot; never generate around a requested date.
export function candleArchive(sample: Candle[]): Candle[] {
  const span =
    sample[sample.length - 1].time -
    sample[0].time +
    (sample[1].time - sample[0].time);
  return sample.map((candle) => ({
    ...candle,
    time: candle.time - span,
    label: marketTime(candle.time - span),
  }));
}
