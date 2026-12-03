// All quotes and generated candles are deterministic UI fixtures, not market data.
import { aggregateCalendarCandles } from "./calendarCandles";
import { candleArchive } from "./candleArchive";

export const contracts = [
  {
    id: "SHFE.cu2701",
    name: "沪铜",
    code: "cu2701",
    exchange: "上期所",
    group: "金属",
    price: 78460,
    change: 1.24,
    tick: 10,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "5 吨 / 手",
    volume: "12.86万",
    position: "18.42万",
  },
  {
    id: "SHFE.au2702",
    name: "沪金",
    code: "au2702",
    exchange: "上期所",
    group: "金属",
    price: 608.36,
    change: 0.86,
    tick: 0.02,
    decimals: 2,
    unit: "元 / 克",
    multiplier: "1,000 克 / 手",
    volume: "9.23万",
    position: "14.57万",
  },
  {
    id: "SHFE.rb2701",
    name: "螺纹钢",
    code: "rb2701",
    exchange: "上期所",
    group: "黑色",
    price: 3348,
    change: -0.71,
    tick: 1,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "86.32万",
    position: "142.68万",
  },
  {
    id: "INE.sc2701",
    name: "原油",
    code: "sc2701",
    exchange: "能源中心",
    group: "能源",
    price: 536.8,
    change: 1.53,
    tick: 0.1,
    decimals: 1,
    unit: "元 / 桶",
    multiplier: "1,000 桶 / 手",
    volume: "6.54万",
    position: "3.81万",
  },
  {
    id: "DCE.m2701",
    name: "豆粕",
    code: "m2701",
    exchange: "大商所",
    group: "农产",
    price: 2986,
    change: -0.43,
    tick: 1,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "72.14万",
    position: "93.26万",
  },
  {
    id: "CZCE.TA701",
    name: "PTA",
    code: "TA701",
    exchange: "郑商所",
    group: "能源",
    price: 5028,
    change: 0.64,
    tick: 2,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "5 吨 / 手",
    volume: "42.79万",
    position: "87.41万",
  },
  {
    id: "DCE.i2701",
    name: "铁矿石",
    code: "i2701",
    exchange: "大商所",
    group: "黑色",
    price: 782.5,
    change: -1.07,
    tick: 0.5,
    decimals: 1,
    unit: "元 / 吨",
    multiplier: "100 吨 / 手",
    volume: "28.63万",
    position: "39.55万",
  },
  {
    id: "SHFE.ag2702",
    name: "沪银",
    code: "ag2702",
    exchange: "上期所",
    group: "金属",
    price: 7546,
    change: 2.18,
    tick: 1,
    decimals: 0,
    unit: "元 / 千克",
    multiplier: "15 千克 / 手",
    volume: "48.15万",
    position: "62.83万",
  },
  {
    id: "DCE.p2701",
    name: "棕榈油",
    code: "p2701",
    exchange: "大商所",
    group: "农产",
    price: 8628,
    change: 0.58,
    tick: 2,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "33.28万",
    position: "47.89万",
  },
  {
    id: "SHFE.al2701",
    name: "沪铝",
    code: "al2701",
    exchange: "上期所",
    group: "金属",
    price: 20430,
    change: -0.29,
    tick: 5,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "5 吨 / 手",
    volume: "10.25万",
    position: "20.18万",
  },
];

export const initialFavorites = contracts
  .slice(0, 8)
  .map((contract) => contract.id);
export const groups = ["全部", "金属", "黑色", "能源", "农产"];
/** @returns {import("../features/market/api/types").Candle[]} */
export function generateCandles(contract, period = "日K") {
  if (period === "月K" || period === "年K") {
    const daily = generateCandles(contract, "日K");
    return aggregateCalendarCandles(
      [...candleArchive(daily), ...daily],
      period,
    );
  }
  let seed = [...((contract.underlyingId || contract.id) + period)].reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = 90;
  const interval = {
    分时: 60000,
    "5分钟": 300000,
    "15分钟": 900000,
    "1小时": 3600000,
    日K: 86400000,
    周K: 604800000,
  }[period];
  const end = Date.UTC(2026, 10, 30, 6, 55);
  const round = (value) =>
    Number(
      (Math.round(value / contract.tick) * contract.tick).toFixed(
        contract.decimals,
      ),
    );
  let previous = contract.price * 0.957;
  const latestPosition = Math.round(parseFloat(contract.position) * 10000);
  const candles = Array.from({ length: count }, (_, index) => {
    const progress = index / (count - 1);
    const wave = Math.sin(index / 8) - Math.sin((count - 1) / 8) * progress;
    const target = contract.price * (0.957 + progress * 0.043 + wave * 0.009);
    const open = previous;
    const close =
      target + (random() - 0.5) * contract.price * 0.007 * (1 - progress);
    const high = Math.max(open, close) + random() * contract.price * 0.003;
    const low = Math.min(open, close) - random() * contract.price * 0.003;
    previous = close;
    const date = new Date(end - (count - index - 1) * interval);
    const chinaDate = new Date(date.getTime() + 8 * 3600000);
    const label =
      interval >= 86400000
        ? chinaDate.toISOString().slice(5, 10).replace("-", "/")
        : chinaDate.toISOString().slice(5, 16).replace("T", " ");
    return {
      time: date.getTime(),
      label,
      open: round(open),
      close: round(close),
      low: round(low),
      high: round(high),
      volume: Math.round(400 + random() * 4500),
      openInterest: Math.round(
        latestPosition * (0.94 + progress * 0.06 + wave * 0.018),
      ),
    };
  });
  return candles;
}
