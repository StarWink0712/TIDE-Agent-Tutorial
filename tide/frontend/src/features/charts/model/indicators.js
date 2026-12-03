import { movingAverage } from "./math.js";

export const parameterGroups = [
  {
    name: "MA 均线",
    description: "收盘价的简单移动平均",
    fields: [
      { key: "maFast", label: "MA 短周期", value: 5 },
      { key: "maMedium", label: "MA 中周期", value: 10 },
      { key: "maSlow", label: "MA 长周期", value: 20 },
    ],
  },
  {
    name: "BOLL 布林带",
    description: "中轨为均线，上下轨为均线 ± 标准差倍数",
    fields: [
      { key: "bollPeriod", label: "BOLL 周期", value: 20 },
      {
        key: "bollMultiplier",
        label: "标准差倍数",
        value: 2,
        min: 0.5,
        max: 5,
        step: 0.5,
      },
    ],
  },
  {
    name: "MACD",
    description: "DIF 为快慢 EMA 之差，柱值为 2 × (DIF − DEA)",
    fields: [
      { key: "macdFast", label: "MACD 快线", value: 12 },
      { key: "macdSlow", label: "MACD 慢线", value: 26 },
      { key: "macdSignal", label: "MACD 信号线", value: 9 },
    ],
  },
  {
    name: "RSI 相对强弱",
    description: "Wilder 平滑算法，参考线为 30 / 70",
    fields: [{ key: "rsiPeriod", label: "RSI 周期", value: 14 }],
  },
];

export const defaultIndicatorParams = Object.fromEntries(
  parameterGroups.flatMap((group) =>
    group.fields.map((field) => [field.key, field.value]),
  ),
);

export const defaultChartSettings = {
  enabled: {
    ma: true,
    boll: false,
    volume: true,
    openInterest: false,
    macd: true,
    rsi: false,
  },
  params: defaultIndicatorParams,
};

export function validateIndicatorParams(params) {
  const errors = {};
  for (const group of parameterGroups) {
    for (const field of group.fields) {
      const value = Number(params[field.key]);
      const min = field.min ?? 2;
      const max = field.max ?? 60;
      const step = field.step ?? 1;
      if (
        !Number.isFinite(value) ||
        value < min ||
        value > max ||
        !Number.isInteger(value / step)
      ) {
        errors[field.key] =
          step === 1
            ? `请输入 ${min}–${max} 的整数`
            : `请输入 ${min}–${max}，步长 ${step}`;
      }
    }
  }
  if (
    !errors.macdFast &&
    !errors.macdSlow &&
    Number(params.macdFast) >= Number(params.macdSlow)
  ) {
    errors.macdFast = "快线周期必须小于慢线周期";
  }
  return errors;
}

export function bollingerBands(candles, period, multiplier) {
  const middle = movingAverage(candles, period);
  const deviation = middle.map((mean, index) => {
    if (mean === null) return null;
    const variance =
      candles
        .slice(index - period + 1, index + 1)
        .reduce((sum, candle) => sum + (candle.close - mean) ** 2, 0) / period;
    return Math.sqrt(variance) * multiplier;
  });
  return {
    middle,
    upper: middle.map((mean, index) =>
      mean === null ? null : mean + deviation[index],
    ),
    lower: middle.map((mean, index) =>
      mean === null ? null : mean - deviation[index],
    ),
  };
}

function exponentialAverage(values, period) {
  const alpha = 2 / (period + 1);
  let previous = values[0];
  return values.map((value) => {
    previous += alpha * (value - previous);
    return previous;
  });
}

export function macd(candles, fast, slow, signal) {
  const closes = candles.map((candle) => candle.close);
  const fastLine = exponentialAverage(closes, fast);
  const slowLine = exponentialAverage(closes, slow);
  const dif = fastLine.map((value, index) => value - slowLine[index]);
  const dea = exponentialAverage(dif, signal);
  return {
    dif,
    dea,
    histogram: dif.map((value, index) => 2 * (value - dea[index])),
  };
}

export function rsi(candles, period) {
  let gain = 0;
  let loss = 0;
  return candles.map((candle, index) => {
    if (index === 0) return null;
    const change = candle.close - candles[index - 1].close;
    const up = Math.max(change, 0);
    const down = Math.max(-change, 0);
    if (index <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
    if (index < period) return null;
    if (gain + loss === 0) return 50;
    return (100 * gain) / (gain + loss);
  });
}
