import type { MarketContract, MarketDataSource } from "./types";
import type { InstrumentWire, QuoteWire } from "./wire";

const exchangeNames: Record<string, string> = {
  SHFE: "上期所",
  DCE: "大商所",
  CZCE: "郑商所",
  CFFEX: "中金所",
  INE: "能源中心",
  GFEX: "广期所",
};
const displayVolume = (value: number) =>
  Number.isFinite(value) ? value.toLocaleString("zh-CN") : "—";

function sessionClock(value: string): string {
  const hours = Number(value.slice(0, 2));
  const day = Math.floor(hours / 24);
  return `${day === 0 ? "" : day === 1 ? "次日 " : `+${day}日 `}${String(hours % 24).padStart(2, "0")}${value.slice(2, 5)}`;
}

export function marketContract(
  instrument: InstrumentWire,
  quote: QuoteWire | undefined,
  mains: Set<string>,
): MarketContract {
  // NaN is only a UI missing-value marker. The wire contract uses JSON null.
  const value = (number: number | null | undefined) => number ?? Number.NaN;
  const volume = value(quote?.volume),
    position = value(quote?.open_interest);
  return {
    id: instrument.symbol,
    name: instrument.name,
    code: instrument.symbol.split(".").at(-1) || instrument.symbol,
    exchange: exchangeNames[instrument.exchange_id] || instrument.exchange_id,
    exchangeId: instrument.exchange_id,
    group: instrument.product_id,
    productKey: `${instrument.exchange_id}.${instrument.product_id}`,
    kind:
      instrument.instrument_class === "CONT"
        ? "continuous"
        : instrument.instrument_class === "FUTURE"
          ? "future"
          : "index",
    isMain: mains.has(instrument.symbol),
    underlyingId: instrument.underlying_symbol || undefined,
    expiryDate: instrument.expires_at,
    unit: instrument.quote_unit?.label ?? "",
    multiplier:
      instrument.volume_multiple === null
        ? "—"
        : String(instrument.volume_multiple),
    tick: value(instrument.price_tick),
    decimals: instrument.price_decimals ?? 2,
    price: value(quote?.last_price),
    change: value(quote?.change),
    changeAmount: value(quote?.change_amount),
    previousSettlement: value(quote?.pre_settlement),
    open: value(quote?.open),
    high: value(quote?.high),
    low: value(quote?.low),
    upperLimit: value(quote?.upper_limit),
    lowerLimit: value(quote?.lower_limit),
    volume: displayVolume(volume),
    volumeValue: volume,
    position: displayVolume(position),
    positionValue: position,
    positionChange: value(quote?.position_change),
    tradingStatus: quote?.updated_at ? "行情快照" : "等待行情",
  };
}

export function marketSnapshot(
  instruments: InstrumentWire[],
  quotes: Map<string, QuoteWire>,
  observeQuotes: NonNullable<MarketDataSource["observeQuotes"]>,
): MarketDataSource {
  const mains = new Set(
    instruments.flatMap((item) =>
      item.instrument_class === "CONT" && item.underlying_symbol
        ? [item.underlying_symbol]
        : [],
    ),
  );
  const contracts = instruments.map((item) =>
    marketContract(item, quotes.get(item.symbol), mains),
  );
  const bySymbol = new Map(instruments.map((item) => [item.symbol, item]));
  return {
    contracts,
    groups: ["全部", ...new Set(instruments.map((item) => item.product_id))],
    exchanges: [
      "全部交易所",
      ...new Set(contracts.map((item) => item.exchange)),
    ],
    initialFavorites: [],
    getCandles: () => [],
    getTicks: () => [],
    getTradingSessions: (contract) => {
      const sessions = bySymbol.get(contract.id)?.trading_sessions || [];
      const counts = { day: 0, night: 0 };
      return sessions.map((session) => ({
        label: `${session.kind === "day" ? "日盘" : "夜盘"} ${++counts[session.kind]}`,
        time: `${sessionClock(session.start)} 至 ${sessionClock(session.end)}`,
      }));
    },
    getOrderBook: (contract) =>
      quotes.get(contract.id) || { asks: [], bids: [] },
    quoteUpdatedAt: (symbol) => quotes.get(symbol)?.updated_at || null,
    observeQuotes,
  };
}
