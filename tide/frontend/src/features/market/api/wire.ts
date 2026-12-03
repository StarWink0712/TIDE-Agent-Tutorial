import { isRecord } from "../../../shared/lib/configValidation";
import type { DepthLevel } from "./types";
import { validDate } from "../model/futuresResearch";

export interface QuoteUnitWire {
  label: string;
  source_url: string;
  published_on: string | null;
  reviewed_on: string;
}

export function parseQuoteUnit(value: unknown): QuoteUnitWire | null {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    typeof value.label !== "string" ||
    !value.label.trim() ||
    typeof value.source_url !== "string" ||
    !/^https?:\/\//.test(value.source_url) ||
    (value.published_on !== null &&
      (typeof value.published_on !== "string" ||
        !validDate(value.published_on))) ||
    typeof value.reviewed_on !== "string" ||
    !validDate(value.reviewed_on)
  )
    throw new Error("报价单位资料无效。");
  return {
    label: value.label,
    source_url: value.source_url,
    published_on: value.published_on,
    reviewed_on: value.reviewed_on,
  };
}

export interface InstrumentWire {
  symbol: string;
  name: string;
  exchange_id: string;
  product_id: string;
  instrument_class: "FUTURE" | "CONT" | "INDEX";
  price_tick: number | null;
  price_decimals: number | null;
  volume_multiple: number | null;
  underlying_symbol: string | null;
  expires_at: string | null;
  trading_sessions: { kind: "day" | "night"; start: string; end: string }[];
  quote_unit: QuoteUnitWire | null;
}
export interface QuoteWire {
  symbol: string;
  updated_at: string | null;
  last_price: number | null;
  pre_settlement: number | null;
  change: number | null;
  change_amount: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  upper_limit: number | null;
  lower_limit: number | null;
  volume: number | null;
  open_interest: number | null;
  position_change: number | null;
  asks: DepthLevel[];
  bids: DepthLevel[];
}
export interface CatalogPage {
  items: InstrumentWire[];
  total: number;
  catalogVersion: string;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("行情字段格式无效。");
  return value;
}
function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}
function number(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("行情数值格式无效。");
  return value;
}
export function parseInstrument(value: unknown): InstrumentWire {
  if (!isRecord(value)) throw new Error("合约资料格式无效。");
  const kind = value.instrument_class;
  if (kind !== "FUTURE" && kind !== "CONT" && kind !== "INDEX")
    throw new Error("未知合约类型。");
  const tick = number(value.price_tick);
  const decimals = number(value.price_decimals);
  if (
    (tick !== null && tick <= 0) ||
    (decimals !== null &&
      (!Number.isInteger(decimals) || decimals < 0 || decimals > 12))
  )
    throw new Error("合约价格精度无效。");
  if (!Array.isArray(value.trading_sessions))
    throw new Error("合约交易时段无效。");
  const sessions = value.trading_sessions.map(
    (session): InstrumentWire["trading_sessions"][number] => {
      if (
        !isRecord(session) ||
        (session.kind !== "day" && session.kind !== "night") ||
        typeof session.start !== "string" ||
        typeof session.end !== "string" ||
        !/^\d{2}:[0-5]\d:[0-5]\d$/.test(session.start) ||
        !/^\d{2}:[0-5]\d:[0-5]\d$/.test(session.end) ||
        session.start >= session.end
      )
        throw new Error("合约交易时段无效。");
      return { kind: session.kind, start: session.start, end: session.end };
    },
  );
  return {
    symbol: text(value.symbol),
    name: text(value.name),
    exchange_id: text(value.exchange_id),
    product_id: text(value.product_id),
    instrument_class: kind,
    price_tick: tick,
    price_decimals: decimals,
    volume_multiple: number(value.volume_multiple),
    underlying_symbol: nullableText(value.underlying_symbol),
    expires_at: nullableText(value.expires_at),
    trading_sessions: sessions,
    quote_unit: parseQuoteUnit(value.quote_unit),
  };
}
export function parseCatalogPage(value: unknown): CatalogPage {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.total !== "number" ||
    !Number.isInteger(value.total) ||
    value.total < 0
  )
    throw new Error("合约目录格式无效。");
  return {
    items: value.items.map(parseInstrument),
    total: value.total,
    catalogVersion: text(value.catalog_version),
  };
}
function depth(value: unknown): DepthLevel[] {
  if (!Array.isArray(value) || value.length > 5)
    throw new Error("盘口格式无效。");
  return value.map((row) => {
    if (!isRecord(row)) throw new Error("盘口格式无效。");
    const price = number(row.price),
      volume = number(row.volume),
      level = number(row.level);
    if (
      price === null ||
      volume === null ||
      volume < 0 ||
      level === null ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 5
    )
      throw new Error("盘口档位无效。");
    return { price, volume, level };
  });
}
export function parseQuote(value: unknown): QuoteWire {
  if (!isRecord(value)) throw new Error("报价格式无效。");
  const updatedAt = nullableText(value.updated_at);
  if (updatedAt !== null && !Number.isFinite(Date.parse(updatedAt)))
    throw new Error("报价时间无效。");
  return {
    symbol: text(value.symbol),
    updated_at: updatedAt,
    last_price: number(value.last_price),
    pre_settlement: number(value.pre_settlement),
    change: number(value.change),
    change_amount: number(value.change_amount),
    open: number(value.open),
    high: number(value.high),
    low: number(value.low),
    upper_limit: number(value.upper_limit),
    lower_limit: number(value.lower_limit),
    volume: number(value.volume),
    open_interest: number(value.open_interest),
    position_change: number(value.position_change),
    asks: depth(value.asks),
    bids: depth(value.bids),
  };
}
