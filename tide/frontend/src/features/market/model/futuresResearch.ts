import type { Candle, MarketContract } from "../api/types";
import type { TermRow } from "../api/futures";

export function spreadEligibility(a: MarketContract, b: MarketContract) {
  if (a.id === b.id) return "请选择两个不同的月份合约。";
  if (a.kind !== "future" || b.kind !== "future")
    return "价差只支持实际月份合约。";
  if (a.productKey !== b.productKey) return "请选择同一品种的合约。";
  if (!a.unit || !b.unit) return "尚未取得报价单位，暂不能计算价差。";
  if (a.unit !== b.unit) return "两腿报价单位不一致，不能直接相减。";
  return "";
}
export function isExpiredContract(
  contract: MarketContract,
  tradingDay?: string,
) {
  return (
    contract.tradingStatus === "已下市" ||
    !!(tradingDay && contract.expiryDate && contract.expiryDate < tradingDay)
  );
}
export function calculateSpread(
  a: MarketContract,
  b: MarketContract,
  left: Candle[],
  right: Candle[],
  count: number,
) {
  const error = spreadEligibility(a, b);
  if (error) throw new Error(error);
  const rightByTime = new Map(
    right
      .filter((item) => Number.isFinite(item.close))
      .map((item) => [item.time, item]),
  );
  const aligned = left
    .filter((item) => Number.isFinite(item.close) && rightByTime.has(item.time))
    .sort((x, y) => x.time - y.time);
  const candles = count ? aligned.slice(-count) : aligned;
  const rows = candles.flatMap((first) => {
    const second = rightByTime.get(first.time);
    return second
      ? [
          {
            time: first.time,
            a: first.close,
            b: second.close,
            value: Number(
              (first.close - second.close).toFixed(
                Math.max(a.decimals, b.decimals),
              ),
            ),
            left: { ...first },
            right: { ...second },
          },
        ]
      : [];
  });
  if (rows.length < 2)
    throw new Error("共同时间点不足 2 个，无法比较。请调整周期或范围。");
  return rows;
}
export function alignTermStructure(
  rows: TermRow[],
  at: string,
  unit: string,
  observedAt?: string,
) {
  return [...rows]
    .sort((a, b) => a.expiry.localeCompare(b.expiry))
    .map((row) => {
      let reason = "";
      if (!row.expiry) reason = "到期日缺失";
      else if (!unit || !row.unit) reason = "报价单位缺失";
      else if (row.unit !== unit) reason = "报价单位不一致";
      else if (row.exclusionReason) reason = row.exclusionReason;
      else if (row.price === null) reason = "未取得价格";
      else if (observedAt && row.observedAt !== observedAt)
        reason = "观察时点不一致";
      else if (
        !observedAt &&
        (!row.at || Date.parse(row.at) !== Date.parse(at))
      )
        reason = "时点不一致";
      return { ...row, value: reason ? null : row.price, reason };
    });
}
export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
