import type { Candle, ChartContract } from "../../market/api/types";
import type { OrderRecord, TradeRecord, TradingAccount } from "./types";
import type { DataPacket } from "../../../shared/lib/readResource";
import { maskAccount } from "./trading";

export interface ProductResult {
  key: string;
  name: string;
  realized: number;
  holdingChange: number;
  commission: number;
  volume: number;
}
export interface ReviewDay {
  day: string;
  openAt: string;
  closeAt: string;
  opening: number | null;
  closing: number | null;
  deposit: number | null;
  withdraw: number | null;
  commission: number | null;
  realized: number | null;
  holdingChange: number | null;
  flows: { at: string; amount: number; before: number; after: number }[] | null;
  products: ProductResult[] | null;
}
export interface ReviewTrade extends TradeRecord {
  accountId: string;
  tradingDay: string;
  product: string;
  commission: number | null;
  contract: ChartContract;
}
export interface AccountHistory {
  accountId: string;
  currency: string;
  source: string;
  coverage: { start: string; end: string };
  expectedDays: string[];
  days: ReviewDay[];
  trades: ReviewTrade[];
  orders: OrderRecord[];
}
export interface ReviewSource {
  load(
    accountId: string,
    signal: AbortSignal,
  ): Promise<DataPacket<AccountHistory>>;
  candles(
    trade: ReviewTrade,
    signal: AbortSignal,
  ): Promise<DataPacket<Candle[]>>;
}
export interface ReviewScope {
  start: string;
  end: string;
  product: string;
}
export interface ReviewNotes {
  [accountId: string]: Record<string, string>;
}
export const dailyNet = (day: ReviewDay) =>
  day.opening === null ||
  day.closing === null ||
  day.deposit === null ||
  day.withdraw === null
    ? null
    : day.closing - day.opening - day.deposit + day.withdraw;
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const productNet = (item: ProductResult) =>
  item.realized + item.holdingChange - item.commission;
function total(values: (number | null)[]) {
  return values.length && values.every((value) => value !== null)
    ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : null;
}
export function analyzeHistory(history: AccountHistory, scope: ReviewScope) {
  const expected = history.expectedDays.filter(
    (day) => day >= scope.start && day <= scope.end,
  );
  const days = history.days
    .filter((day) => day.day >= scope.start && day.day <= scope.end)
    .sort((a, b) => a.day.localeCompare(b.day));
  const gaps: string[] = [];
  if (!scope.start || !scope.end || scope.start > scope.end)
    gaps.push("请选择有效的起止交易日。");
  if (scope.start < history.coverage.start || scope.end > history.coverage.end)
    gaps.push("所选区间超出历史覆盖范围。");
  for (const day of expected)
    if (days.filter((item) => item.day === day).length !== 1)
      gaps.push(`${day} 日记录缺失或重复。`);
  if (days.some((day) => !expected.includes(day.day)))
    gaps.push("交易日清单与日记录不一致。");
  if (!expected.length) gaps.push("所选区间没有交易日记录。");
  const complete = !gaps.length;
  const continuous = days.every(
    (day, index) =>
      index === 0 ||
      (day.opening !== null &&
        days[index - 1].closing !== null &&
        near(day.opening, days[index - 1].closing ?? 0)),
  );
  if (!continuous) gaps.push("日权益不连续，区间净盈亏需核对后计算。");
  const products = new Map<string, ProductResult>();
  for (const day of days)
    for (const item of day.products || []) {
      const previous = products.get(item.key);
      products.set(
        item.key,
        previous
          ? {
              ...item,
              realized: previous.realized + item.realized,
              holdingChange: previous.holdingChange + item.holdingChange,
              commission: previous.commission + item.commission,
              volume: previous.volume + item.volume,
            }
          : { ...item },
      );
    }
  const productComplete =
    complete && days.every((day) => day.products !== null);
  const rows = days.map((day) => {
    const selected = day.products?.find((item) => item.key === scope.product);
    let net = dailyNet(day);
    let commission = day.commission;
    if (scope.product) {
      net = null;
      commission = null;
      if (day.products) {
        net = selected ? productNet(selected) : 0;
        commission = selected?.commission ?? 0;
      }
    }
    return {
      day: day.day,
      opening: scope.product ? null : day.opening,
      closing: scope.product ? null : day.closing,
      deposit: scope.product ? null : day.deposit,
      withdraw: scope.product ? null : day.withdraw,
      net,
      commission,
    };
  });
  for (const day of days) {
    const net = dailyNet(day);
    if (net === null)
      gaps.push(`${day.day} 缺少权益或出入金合计，净盈亏不可用。`);
    if (day.commission === null) gaps.push(`${day.day} 缺少手续费记录。`);
    if (
      net !== null &&
      day.realized !== null &&
      day.holdingChange !== null &&
      day.commission !== null &&
      !near(net, day.realized + day.holdingChange - day.commission)
    )
      gaps.push(`${day.day} 权益与盈亏分项不一致。`);
    if (
      day.products &&
      day.realized !== null &&
      day.holdingChange !== null &&
      day.commission !== null &&
      (!near(
        day.products.reduce((sum, p) => sum + productNet(p), 0),
        day.realized + day.holdingChange - day.commission,
      ) ||
        !near(
          day.products.reduce((sum, p) => sum + p.commission, 0),
          day.commission,
        ))
    )
      gaps.push(`${day.day} 品种分项与账户合计不一致。`);
  }
  const nav: { x: number; value: number; label: string }[] = [];
  let reason = complete ? "" : "交易日记录不完整，无法计算收益与回撤。";
  let value = 1;
  let previousClose: number | null = null;
  let previousEnd = -Infinity;
  for (const day of days) {
    if (reason) break;
    const start = Date.parse(day.openAt),
      end = Date.parse(day.closeAt);
    if (
      day.opening === null ||
      day.closing === null ||
      day.opening <= 0 ||
      day.closing <= 0 ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start >= end ||
      start <= previousEnd
    ) {
      reason = `${day.day} 缺少有效的期初或期末权益。`;
      break;
    }
    if (previousClose !== null && !near(previousClose, day.opening)) {
      reason = `${day.day} 期初权益与上一交易日不连续。`;
      break;
    }
    if (day.flows === null || day.deposit === null || day.withdraw === null) {
      reason = `${day.day} 缺少现金流时点或前后估值。`;
      break;
    }
    if (
      !near(
        day.flows.reduce((sum, flow) => sum + Math.max(0, flow.amount), 0),
        day.deposit,
      ) ||
      !near(
        day.flows.reduce((sum, flow) => sum + Math.max(0, -flow.amount), 0),
        day.withdraw,
      )
    ) {
      reason = `${day.day} 现金流明细与出入金合计不一致。`;
      break;
    }
    if (!nav.length) nav.push({ x: start, value, label: `${day.day} 期初` });
    let base = day.opening;
    let last = start;
    for (const flow of day.flows) {
      const at = Date.parse(flow.at);
      if (
        !Number.isFinite(at) ||
        at <= last ||
        at >= end ||
        flow.before <= 0 ||
        flow.after <= 0 ||
        !near(flow.after, flow.before + flow.amount)
      ) {
        reason = `${day.day} 现金流估值或时间顺序不完整。`;
        break;
      }
      value *= flow.before / base;
      nav.push({ x: at, value, label: flow.at });
      base = flow.after;
      last = at;
    }
    if (reason) break;
    value *= day.closing / base;
    nav.push({ x: end, value, label: day.day });
    previousClose = day.closing;
    previousEnd = end;
  }
  let peak = 1,
    drawdown = 0;
  for (const point of nav) {
    peak = Math.max(peak, point.value);
    drawdown = Math.max(drawdown, 1 - point.value / peak);
  }
  if (scope.product) reason = "品种维度展示分项盈亏，不分摊账户权益和收益率。";
  if (scope.product && !productComplete)
    gaps.push("品种分项不完整，无法计算区间合计。");
  const trades = history.trades.filter(
    (trade) =>
      trade.accountId === history.accountId &&
      trade.tradingDay >= scope.start &&
      trade.tradingDay <= scope.end &&
      (!scope.product || trade.product === scope.product),
  );
  let cumulative = 0;
  let missing = false;
  const points = expected.map((day) => {
    const row = rows.find((item) => item.day === day);
    if (!row || row.net === null || !complete) missing = true;
    cumulative += row?.net ?? 0;
    return {
      x: Date.parse(`${day}T15:00:00+08:00`),
      label: day,
      value: scope.product
        ? missing
          ? null
          : cumulative
        : (row?.closing ?? null),
    };
  });
  return {
    scope,
    rows,
    trades,
    gaps,
    products: productComplete
      ? [...products.values()].map((item) => ({
          ...item,
          net: productNet(item),
        }))
      : [],
    points,
    net:
      complete && (scope.product ? productComplete : continuous)
        ? total(rows.map((row) => row.net))
        : null,
    commission:
      complete && (!scope.product || productComplete)
        ? total(rows.map((row) => row.commission))
        : null,
    deposit:
      complete && !scope.product ? total(rows.map((row) => row.deposit)) : null,
    withdraw:
      complete && !scope.product
        ? total(rows.map((row) => row.withdraw))
        : null,
    returnRate: reason ? null : value - 1,
    drawdown: reason ? null : drawdown,
    nav: reason ? [] : nav,
    reason,
  };
}
export type AccountAnalytics = ReturnType<typeof analyzeHistory>;
export interface ReviewExportOptions {
  days: boolean;
  trades: boolean;
  notes: boolean;
  masked: boolean;
}
export function reviewExport(
  account: TradingAccount,
  history: AccountHistory,
  scope: ReviewScope,
  notes: ReviewNotes,
  options: ReviewExportOptions,
) {
  const analytics = analyzeHistory(history, scope);
  return {
    account: options.masked
      ? maskAccount(account.accountNumber)
      : account.accountNumber,
    currency: history.currency,
    source: history.source,
    scope: { ...scope },
    gaps: analytics.gaps,
    ...(options.days
      ? { days: analytics.rows.map((row) => ({ ...row })) }
      : {}),
    ...(options.trades
      ? {
          trades: analytics.trades.map((trade) => ({
            id: trade.id,
            orderId: trade.orderId,
            symbol: trade.symbol,
            tradingDay: trade.tradingDay,
            time: trade.time,
            direction: trade.direction,
            offset: trade.offset,
            price: trade.price,
            volume: trade.volume,
            commission: trade.commission,
            ...(options.notes
              ? { note: notes[account.id]?.[trade.id] || "" }
              : {}),
          })),
        }
      : {}),
  };
}
