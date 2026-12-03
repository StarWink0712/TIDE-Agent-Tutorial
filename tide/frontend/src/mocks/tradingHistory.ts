import type {
  AccountHistory,
  ReviewDay,
  ReviewSource,
  ReviewTrade,
} from "../features/trading/model/review";
import type { Candle } from "../features/market/api/types";
import { ReadFailure } from "../shared/lib/readResource";
import { mockMarketData } from "./marketDataSource";
import { mockTradingPreview } from "./trading";

const dates = [
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2026-11-27",
  "2026-11-30",
];
const opening = [500000, 504800, 523000, 525900, 508840];
const closing = [504800, 523000, 525900, 508840, 506820];
const realized = [2800, -1000, 1600, -900, -320];
const holding = [2120, -660, 1460, -980, -1520];
const fees = [120, 140, 160, 180, 180];
const symbols = ["SHFE.cu2701", "DCE.m2701"];
const days: ReviewDay[] = dates.map((day, i) => ({
  day,
  openAt: `${day}T08:50:00+08:00`,
  closeAt: `${day}T15:10:00+08:00`,
  opening: opening[i],
  closing: closing[i],
  realized: realized[i],
  holdingChange: holding[i],
  commission: fees[i],
  deposit: i === 1 ? 20000 : 0,
  withdraw: i === 3 ? 15000 : 0,
  flows:
    i === 1
      ? [
          {
            at: `${day}T10:00:00+08:00`,
            amount: 20000,
            before: 505000,
            after: 525000,
          },
        ]
      : i === 3
        ? [
            {
              at: `${day}T10:00:00+08:00`,
              amount: -15000,
              before: 525000,
              after: 510000,
            },
          ]
        : [],
  products: [
    {
      key: "cu",
      name: "沪铜",
      realized: realized[i] * 0.6,
      holdingChange: holding[i] * 0.6,
      commission: fees[i] * 0.6,
      volume: 2,
    },
    {
      key: "m",
      name: "豆粕",
      realized: realized[i] * 0.4,
      holdingChange: holding[i] * 0.4,
      commission: fees[i] * 0.4,
      volume: i === 4 ? 4 : 2,
    },
  ],
}));
const trades: ReviewTrade[] = dates.flatMap((day, i) => {
  const source =
    i === 4
      ? mockTradingPreview.trades
      : symbols.map(
          (symbol, index) =>
            ({
              id: `H-${i}-${index}`,
              orderId: `O-${i}-${index}`,
              symbol,
              direction: index === 0 ? "BUY" : "SELL",
              offset: "OPEN",
              price: index === 0 ? 78200 : 3005,
              volume: 2,
              time: "10:12:09",
            }) satisfies (typeof mockTradingPreview.trades)[number],
        );
  return source.map((trade) => {
    const contract = mockMarketData.contracts.find(
      (item) => item.id === trade.symbol,
    );
    if (!contract) throw new Error("History fixture contract missing");
    const copper = trade.symbol === symbols[0];
    return {
      ...trade,
      time: `${day}T${trade.time}+08:00`,
      accountId: "preview",
      tradingDay: day,
      product: copper ? "cu" : "m",
      commission: fees[i] * (copper ? 0.6 : i === 4 ? 0.2 : 0.4),
      contract,
    };
  });
});
export const mockAccountHistory: AccountHistory = {
  accountId: "preview",
  currency: "CNY",
  source: "本地样例",
  coverage: { start: dates[0], end: dates[4] },
  expectedDays: dates,
  days,
  trades,
  orders: [
    ...mockTradingPreview.orders,
    ...trades
      .filter((trade) => trade.tradingDay !== dates[4])
      .map((trade) => ({
        id: trade.orderId,
        accountId: "preview",
        symbol: trade.symbol,
        direction: trade.direction,
        offset: trade.offset,
        price: trade.price,
        volume: trade.volume,
        filled: trade.volume,
        status: "filled" as const,
        time: trade.time,
        message: "历史成交记录",
      })),
  ],
};
const archives = new Map(
  trades.map((trade) => {
    const start = Date.parse(`${trade.tradingDay}T09:00:00+08:00`);
    const candles: Candle[] = Array.from({ length: 72 }, (_, i) => {
      const time = start + i * 300000;
      const base =
        (trade.product === "cu" ? 78200 : 3005) +
        Math.round(Math.sin(i / 5) * 7) * trade.contract.tick;
      const executions = trades
        .filter(
          (item) =>
            item.symbol === trade.symbol &&
            item.tradingDay === trade.tradingDay &&
            Date.parse(item.time) >= time &&
            Date.parse(item.time) < time + 300000,
        )
        .map((item) => item.price);
      return {
        time,
        label: new Date(time).toISOString(),
        open: base,
        close: base + trade.contract.tick,
        high: Math.max(base + trade.contract.tick * 3, ...executions),
        low: Math.min(base - trade.contract.tick * 3, ...executions),
        volume: 200 + i * 2,
        openInterest: 50000 + i * 12,
      };
    });
    return [`${trade.symbol}:${trade.tradingDay}`, candles];
  }),
);
export const mockReviewSource: ReviewSource = {
  async load(accountId, signal) {
    signal.throwIfAborted();
    if (accountId !== "preview") throw new ReadFailure("DISCONNECTED");
    return {
      data: structuredClone(mockAccountHistory),
      updatedAt: "2026-11-30T15:10:00+08:00",
    };
  },
  async candles(trade, signal) {
    signal.throwIfAborted();
    const candles =
      trade.accountId === "preview"
        ? archives.get(`${trade.symbol}:${trade.tradingDay}`)
        : undefined;
    if (!candles) throw new ReadFailure("UNAVAILABLE");
    return {
      data: structuredClone(candles),
      updatedAt: "2026-11-30T15:10:00+08:00",
    };
  },
};
