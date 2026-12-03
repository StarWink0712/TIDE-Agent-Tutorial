import type {
  FuturesDataSource,
  FuturesDataset,
  FuturesMetadata,
  CalendarDay,
  TermRow,
} from "../features/market/api/futures";
import { mockMarketData } from "./marketDataSource";
import type { MarketContract } from "../features/market/api/types";

const tradingDay = "2026-11-30";
const snapshotAt = "2026-11-30T14:55:00+08:00";
const dayOffset = (day: string, offset: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86400000)
    .toISOString()
    .slice(0, 10);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const isTrading = (day: string) => weekday(day) !== 0 && weekday(day) !== 6;
const allDays = Array.from({ length: 61 }, (_, index) =>
  dayOffset("2026-11-01", index),
);
const publishedDays = allDays.filter(
  (day) => day <= tradingDay && isTrading(day),
);
function settlementPrice(contract: MarketContract, day: string) {
  const index = publishedDays.indexOf(day);
  return index === 3
    ? null
    : Number(
        (
          contract.previousSettlement +
          (index - 10) * contract.tick * 3
        ).toFixed(contract.decimals),
      );
}
const metadata = (unit: string): FuturesMetadata => ({
  source: "行情数据样例",
  unit,
  coverage: { start: "2026-11-01", end: "2026-12-31" },
  availability: "available",
});
function dateAvailability(day: string): FuturesMetadata["availability"] {
  if (day < "2026-11-01" || day > "2026-12-31") return "no-coverage";
  if (!isTrading(day)) return "closed";
  return day > tradingDay ? "not-published" : "available";
}
export const mockFuturesData: FuturesDataSource = {
  tradingDay,
  snapshotAt,
  async query(query, signal) {
    signal.throwIfAborted();
    const contract = mockMarketData.contracts.find((item) =>
      "symbol" in query
        ? item.id === query.symbol
        : "product" in query
          ? item.productKey === query.product && item.kind === "future"
          : item.id === query.a,
    );
    if (!contract) throw new Error("Unknown fixture contract");
    const meta = metadata(contract.unit);
    let data: FuturesDataset;
    switch (query.kind) {
      case "calendar": {
        const days = allDays
          .filter((day) => day.startsWith(query.month))
          .map((day): CalendarDay => {
            const trading = isTrading(day);
            const sessions = trading
              ? mockMarketData.getTradingSessions(contract).map((session) => {
                  const [start, endLabel] = session.time.split(" – ");
                  const end = endLabel.replace("次日 ", "");
                  const night = session.label === "夜盘";
                  const base = night
                    ? dayOffset(day, weekday(day) === 1 ? -3 : -1)
                    : day;
                  return {
                    label: session.label,
                    start: `${base}T${start}:00+08:00`,
                    end: `${endLabel.startsWith("次日 ") ? dayOffset(base, 1) : base}T${end}:00+08:00`,
                  };
                })
              : [];
            return {
              day,
              trading,
              note: trading ? "正常交易日" : "周末休市",
              sessions,
            };
          });
        data = {
          ...meta,
          unit: "北京时间",
          kind: "calendar",
          days,
          availability: days.length ? "available" : "no-coverage",
        };
        break;
      }
      case "settlement": {
        const days = allDays.filter(
          (day) =>
            day >= query.start &&
            day <= query.end &&
            day <= tradingDay &&
            isTrading(day),
        );
        const rows = days.map((day) => ({
          day,
          price: settlementPrice(contract, day),
        }));
        data = {
          ...meta,
          kind: "settlement",
          coverage: { start: "2026-11-02", end: tradingDay },
          rows,
          availability: rows.length
            ? "available"
            : dateAvailability(query.start),
        };
        if (!rows.length && data.availability === "available")
          data.availability = "no-coverage";
        break;
      }
      case "ranking": {
        const availability =
          contract.exchangeId === "CFFEX"
            ? "no-coverage"
            : dateAvailability(query.day);
        const offset =
          query.metric === "volume"
            ? 21000
            : query.metric === "long"
              ? 9000
              : 7800;
        data = {
          ...meta,
          kind: "ranking",
          unit: "手",
          coverage: { start: "2026-11-02", end: tradingDay },
          availability,
          scope: "合约会员前 20 名；会员汇总口径",
          rows:
            availability === "available"
              ? Array.from({ length: 20 }, (_, index) => ({
                  rank: index + 1,
                  member: `会员 ${String(index + 1).padStart(2, "0")}`,
                  quantity: offset - index * 270,
                  change:
                    index === 2
                      ? null
                      : (index % 2 ? -1 : 1) * (160 + index * 14),
                }))
              : [],
        };
        break;
      }
      case "spread": {
        const second = mockMarketData.contracts.find(
          (item) => item.id === query.b,
        );
        if (!second) throw new Error("Unknown fixture leg");
        const a = mockMarketData.getCandles(contract, query.period);
        const b = mockMarketData
          .getCandles(second, query.period)
          .filter((_, index) => index % 7 !== 0);
        data = {
          ...meta,
          kind: "spread",
          a,
          b,
          coverage: {
            start: new Date(a[0].time).toISOString(),
            end: new Date(a.at(-1)?.time ?? 0).toISOString(),
          },
        };
        break;
      }
      case "term": {
        const availability =
          query.basis === "settlement"
            ? dateAvailability(query.at)
            : query.at === snapshotAt
              ? "available"
              : "no-coverage";
        const base =
          query.basis === "settlement"
            ? contract.previousSettlement
            : contract.price;
        const rows: TermRow[] = [1, 2, 3, 4, 5, 6].map((month, index) => {
          const code = `${contract.productKey.split(".")[1]}${contract.exchangeId === "CZCE" ? "7" : "27"}${String(month).padStart(2, "0")}`;
          const symbol = `${contract.exchangeId}.${code}`;
          const existing = mockMarketData.contracts.find(
            (item) => item.id === symbol,
          );
          const at =
            index === 2
              ? null
              : index === 4
                ? query.basis === "settlement"
                  ? dayOffset(query.at, weekday(query.at) === 1 ? -3 : -1)
                  : "2026-11-30T14:54:00+08:00"
                : query.at;
          const price =
            existing && at
              ? query.basis === "settlement"
                ? settlementPrice(existing, at)
                : existing.price
              : Number(
                  (base + (index - 1) * contract.tick * 18).toFixed(
                    contract.decimals,
                  ),
                );
          return {
            symbol,
            code,
            expiry: `2027-${String(month).padStart(2, "0")}-15`,
            unit: contract.unit,
            price: index === 2 ? null : price,
            at,
          };
        });
        data = {
          ...meta,
          kind: "term",
          rows: availability === "available" ? rows : [],
          availability,
          coverage: { start: rows[0].expiry, end: rows[5].expiry },
        };
        break;
      }
    }
    return { data, updatedAt: snapshotAt };
  },
};
