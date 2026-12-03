export function movingAverage(candles, windowSize) {
  return candles.map((_, index) =>
    index < windowSize - 1
      ? null
      : candles
          .slice(index - windowSize + 1, index + 1)
          .reduce((sum, candle) => sum + candle.close, 0) / windowSize,
  );
}
