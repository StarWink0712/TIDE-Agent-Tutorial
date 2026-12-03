import { contracts, generateCandles } from "./market.js";

// Additional fixture instruments expand the prototype catalog, not SDK coverage.
const additional = [
  {
    id: "SHFE.ni2701",
    name: "沪镍",
    code: "ni2701",
    exchange: "上期所",
    group: "金属",
    price: 126880,
    change: -1.36,
    tick: 10,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "1 吨 / 手",
    volume: "19.86万",
    position: "8.12万",
  },
  {
    id: "SHFE.zn2701",
    name: "沪锌",
    code: "zn2701",
    exchange: "上期所",
    group: "金属",
    price: 24680,
    change: 0.92,
    tick: 5,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "5 吨 / 手",
    volume: "8.78万",
    position: "10.56万",
  },
  {
    id: "DCE.c2701",
    name: "玉米",
    code: "c2701",
    exchange: "大商所",
    group: "农产",
    price: 2245,
    change: 0.36,
    tick: 1,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "22.46万",
    position: "56.19万",
  },
  {
    id: "DCE.j2701",
    name: "焦炭",
    code: "j2701",
    exchange: "大商所",
    group: "黑色",
    price: 1856.5,
    change: -1.67,
    tick: 0.5,
    decimals: 1,
    unit: "元 / 吨",
    multiplier: "100 吨 / 手",
    volume: "3.12万",
    position: "4.76万",
  },
  {
    id: "CZCE.SR701",
    name: "白糖",
    code: "SR701",
    exchange: "郑商所",
    group: "农产",
    price: 5846,
    change: 0.55,
    tick: 1,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "15.72万",
    position: "27.84万",
  },
  {
    id: "CZCE.MA701",
    name: "甲醇",
    code: "MA701",
    exchange: "郑商所",
    group: "能源",
    price: 2492,
    change: -0.88,
    tick: 1,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "10 吨 / 手",
    volume: "68.73万",
    position: "81.32万",
  },
  {
    id: "GFEX.si2701",
    name: "工业硅",
    code: "si2701",
    exchange: "广期所",
    group: "新能源",
    price: 10360,
    change: 1.82,
    tick: 5,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "5 吨 / 手",
    volume: "17.52万",
    position: "21.36万",
  },
  {
    id: "GFEX.lc2701",
    name: "碳酸锂",
    code: "lc2701",
    exchange: "广期所",
    group: "新能源",
    price: 81200,
    change: 2.71,
    tick: 20,
    decimals: 0,
    unit: "元 / 吨",
    multiplier: "1 吨 / 手",
    volume: "35.68万",
    position: "23.94万",
  },
  {
    id: "CFFEX.IF2703",
    name: "沪深300",
    code: "IF2703",
    exchange: "中金所",
    group: "金融",
    price: 3928.6,
    change: 0.63,
    tick: 0.2,
    decimals: 1,
    unit: "点",
    multiplier: "300 元 / 点",
    volume: "6.34万",
    position: "11.32万",
  },
  {
    id: "CFFEX.T2703",
    name: "十年国债",
    code: "T2703",
    exchange: "中金所",
    group: "金融",
    price: 106.825,
    change: -0.08,
    tick: 0.005,
    decimals: 3,
    unit: "元 / 百元面值",
    multiplier: "100 万元 / 手",
    volume: "8.97万",
    position: "18.65万",
  },
];

const secondaryMonths = [
  {
    source: "SHFE.cu2701",
    code: "cu2702",
    price: 78620,
    volume: "7.25万",
    position: "10.68万",
  },
  {
    source: "SHFE.au2702",
    code: "au2704",
    price: 612.48,
    volume: "3.52万",
    position: "5.21万",
  },
  {
    source: "SHFE.rb2701",
    code: "rb2705",
    price: 3396,
    volume: "41.58万",
    position: "58.32万",
  },
  {
    source: "DCE.m2701",
    code: "m2705",
    price: 3042,
    volume: "32.47万",
    position: "43.91万",
  },
].map((month) => {
  const original = contracts.find((item) => item.id === month.source);
  if (!original) throw new Error(`Unknown fixture contract: ${month.source}`);
  return {
    ...original,
    ...month,
    id: `${original.id.split(".")[0]}.${month.code}`,
    isMain: false,
  };
});

export function roundToTick(value, contract) {
  return Number(
    (Math.round(value / contract.tick) * contract.tick).toFixed(
      contract.decimals,
    ),
  );
}

const futures = [...contracts, ...additional, ...secondaryMonths].map(
  (contract, index) => {
    const exchangeId = contract.id.split(".")[0];
    const product = contract.code.replace(/\d/g, "");
    const previousSettlement = roundToTick(
      contract.price / (1 + contract.change / 100),
      contract,
    );
    const candle = generateCandles(contract, "日K").at(-1);
    return {
      ...contract,
      kind: "future",
      isMain: contract.isMain !== false,
      exchangeId,
      productKey: `${exchangeId}.${product}`,
      previousSettlement,
      change: Number(
        (
          ((contract.price - previousSettlement) / previousSettlement) *
          100
        ).toFixed(2),
      ),
      changeAmount: Number(
        (contract.price - previousSettlement).toFixed(contract.decimals),
      ),
      open: candle.open,
      high: candle.high,
      low: candle.low,
      upperLimit: roundToTick(previousSettlement * 1.08, contract),
      lowerLimit: roundToTick(previousSettlement * 0.92, contract),
      volumeValue: Math.round(parseFloat(contract.volume) * 10000),
      positionValue: Math.round(parseFloat(contract.position) * 10000),
      positionChange: (index % 2 ? -1 : 1) * (800 + index * 173),
      expiryDate: `2027-${contract.code.slice(-2)}-15`,
      tradingStatus: "连续交易",
    };
  },
);

const continuous = futures
  .filter((contract) => contract.isMain)
  .slice(0, 6)
  .map((contract) => ({
    ...contract,
    id: `KQ.m@${contract.productKey}`,
    code: `KQ.m@${contract.productKey}`,
    name: `${contract.name}主连`,
    kind: "continuous",
    isMain: false,
    underlyingId: contract.id,
    expiryDate: null,
  }));

export const marketContracts = [...futures, ...continuous];
export const catalogGroups = [
  "全部",
  ...new Set(futures.map((contract) => contract.group)),
];
export const exchanges = [
  "全部交易所",
  ...new Set(futures.map((contract) => contract.exchange)),
];
export function generateOrderBook(contract) {
  const seed = [...contract.id].reduce(
    (sum, letter) => sum + letter.charCodeAt(0),
    0,
  );
  return {
    asks: Array.from({ length: 5 }, (_, index) => ({
      level: index + 1,
      price: roundToTick(
        contract.price + (index + 1) * contract.tick,
        contract,
      ),
      volume: 30 + ((seed + index * 57) % 190),
    })),
    bids: Array.from({ length: 5 }, (_, index) => ({
      level: index + 1,
      price: roundToTick(contract.price - index * contract.tick, contract),
      volume: 45 + ((seed + index * 83) % 210),
    })),
  };
}

export function generateTicks(contract, count = 50) {
  let newerVolume = 0;
  let newerPositionChange = 0;
  return Array.from({ length: count }, (_, index) => {
    const volumeDelta = 3 + ((index * 17 + contract.price) % 64);
    const positionChange = index % 3 === 0 ? 2 + (index % 7) : 0 - (index % 5);
    const tick = {
      time: new Date(Date.UTC(2026, 10, 30, 14, 55) - index * 3000)
        .toISOString()
        .slice(11, 19),
      price: roundToTick(
        contract.price + [0, 1, -1, 0, 2, 1][index % 6] * contract.tick,
        contract,
      ),
      volumeDelta: Math.floor(volumeDelta),
      positionChange,
      cumulativeVolume: contract.volumeValue - newerVolume,
      position: contract.positionValue - newerPositionChange,
    };
    newerVolume += tick.volumeDelta;
    newerPositionChange += positionChange;
    return tick;
  });
}

export function tradingSessions(contract) {
  if (contract.exchangeId === "CFFEX") {
    return [
      { label: "上午", time: "09:30 – 11:30" },
      {
        label: "下午",
        time:
          contract.productKey === "CFFEX.T" ? "13:00 – 15:15" : "13:00 – 15:00",
        current: true,
      },
    ];
  }
  const sessions = [
    { label: "日盘一", time: "09:00 – 10:15" },
    { label: "日盘二", time: "10:30 – 11:30" },
    { label: "日盘三", time: "13:30 – 15:00", current: true },
  ];
  if (contract.exchangeId === "GFEX") return sessions;
  let nightEnd = "23:00";
  if (["SHFE.au", "SHFE.ag", "INE.sc"].includes(contract.productKey))
    nightEnd = "次日 02:30";
  else if (contract.group === "金属") nightEnd = "次日 01:00";
  return [{ label: "夜盘", time: `21:00 – ${nightEnd}` }, ...sessions];
}
