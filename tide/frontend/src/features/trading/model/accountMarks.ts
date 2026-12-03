import type { AccountMark } from "../../charts/model/accountMarks";
import type {
  AccountTradingSettings,
  OrderRecord,
  TradingPreview,
} from "./types";
import { isWorking, offsetLabels, orderStatuses } from "./trading";

export function buildAccountMarks(
  snapshot: Omit<TradingPreview, "account"> | undefined,
  orders: OrderRecord[],
  accountId: string,
  symbol: string,
  settings: AccountTradingSettings,
): AccountMark[] {
  if (!snapshot) return [];
  return [
    ...(settings.markers.positions
      ? snapshot.positions
          .filter((item) => item.symbol === symbol)
          .map((item): AccountMark => ({
            id: item.id,
            kind: "position",
            price: item.openPrice,
            direction: item.side,
            label: `${item.side === "BUY" ? "多" : "空"}仓成本 ${item.openPrice} · ${item.today + item.yesterday} 手`,
          }))
      : []),
    ...(settings.markers.orders
      ? orders
          .filter(
            (item) =>
              item.accountId === accountId &&
              item.symbol === symbol &&
              isWorking(item),
          )
          .map((item): AccountMark => ({
            id: item.id,
            kind: "order",
            price: item.price,
            direction: item.direction,
            label: `${orderStatuses[item.status]} ${item.price} · 剩余 ${item.volume - item.filled} 手`,
          }))
      : []),
    ...(settings.markers.trades
      ? snapshot.trades
          .filter((item) => item.symbol === symbol)
          .map((item): AccountMark => ({
            id: item.id,
            kind: "trade",
            price: item.price,
            direction: item.direction,
            label: `${item.direction === "BUY" ? "买" : "卖"}${offsetLabels[item.offset]} ${item.price} · ${item.volume} 手`,
            time:
              /^\d{2}:\d{2}:\d{2}$/.test(item.time) &&
              item.time >= "08:00:00" &&
              item.time < "16:00:00"
                ? Date.parse(`${snapshot.funds.tradingDay}T${item.time}+08:00`)
                : undefined,
            tradingDay: snapshot.funds.tradingDay,
          }))
      : []),
  ];
}
