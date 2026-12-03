import type { DepthLevel, MarketContract } from "../../market/api/types";
import type {
  AccountTradingSettings,
  FundsSnapshot,
  OrderDraft,
} from "./types";

export function defaultTradingSettings(): AccountTradingSettings {
  return {
    readOnly: false,
    preferences: { defaultVolume: 1, priceSource: "last", offsetTicks: 0 },
    protection: { allowOpen: true, maxVolume: null, dailyLossWarning: null },
    markers: { positions: true, orders: true, trades: true },
  };
}
export function validateTradingSettings(settings: AccountTradingSettings) {
  const { preferences, protection } = settings;
  if (
    !Number.isSafeInteger(preferences.defaultVolume) ||
    preferences.defaultVolume < 1
  )
    return "默认手数必须为正整数。";
  if (!Number.isSafeInteger(preferences.offsetTicks))
    return "偏移 Tick 必须为整数。";
  if (
    protection.maxVolume !== null &&
    (!Number.isSafeInteger(protection.maxVolume) || protection.maxVolume < 1)
  )
    return "单笔最大手数必须为正整数，或留空。";
  if (
    protection.dailyLossWarning !== null &&
    (!Number.isFinite(protection.dailyLossWarning) ||
      protection.dailyLossWarning <= 0)
  )
    return "日亏损提醒金额必须大于 0，或留空。";
  return "";
}
export function preferencePrice(
  contract: MarketContract,
  book: { asks: DepthLevel[]; bids: DepthLevel[] },
  direction: OrderDraft["direction"],
  preferences: AccountTradingSettings["preferences"],
) {
  let price = contract.price;
  if (preferences.priceSource !== "last") {
    const useAsk =
      (direction === "BUY") === (preferences.priceSource === "opponent");
    const quote = (useAsk ? book.asks : book.bids).find(
      (level) => level.level === 1,
    );
    if (!quote) return "";
    price = quote.price;
  }
  return String(
    Number(
      (
        Math.round(price / contract.tick) * contract.tick +
        preferences.offsetTicks * contract.tick
      ).toFixed(contract.decimals),
    ),
  );
}
export function dailyLossMessage(
  funds: FundsSnapshot | undefined,
  settings: AccountTradingSettings,
) {
  const limit = settings.protection.dailyLossWarning;
  if (limit === null) return "";
  if (
    !funds ||
    funds.closeProfit === null ||
    funds.positionProfit === null ||
    funds.commission === null
  )
    return "日亏损提醒：缺少当日盈亏或费用，暂无法核对。";
  const net = funds.closeProfit + funds.positionProfit - funds.commission;
  return net <= -limit
    ? `日亏损提醒：快照净盈亏 ${net.toFixed(2)} 元，已达到 ${limit.toFixed(2)} 元阈值。此项仅提醒，不阻止提交。`
    : "";
}
