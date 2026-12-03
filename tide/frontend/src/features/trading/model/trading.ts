import type { MarketContract } from "../../market/api/types";
import type {
  AccountDraft,
  OrderDraft,
  OrderRecord,
  PositionSnapshot,
  TradingAccount,
  TradingWorkspace,
  TradeProtectionRule,
} from "./types";

export const accountModes = {
  preview: "界面预览",
  simulation: "模拟账户",
  live: "实盘账户",
};
export const offsetLabels = {
  OPEN: "开仓",
  CLOSE: "平仓",
  CLOSETODAY: "平今",
  CLOSEYESTERDAY: "平昨",
};
export const orderStatuses = {
  pending: "待发送",
  sending: "发送中",
  accepted: "已受理",
  cancelling: "撤单中",
  working: "未成交",
  partial: "部分成交",
  filled: "全部成交",
  cancelled: "已撤销",
  rejected: "已拒绝",
  unknown: "待核对",
};
export const emptyAccountDraft: AccountDraft = {
  name: "",
  mode: "simulation",
  broker: "",
  accountNumber: "",
  channel: "relay",
  frontUrl: "",
  brokerCode: "",
  appId: "",
};
export const isWorking = (order: OrderRecord) =>
  [
    "pending",
    "sending",
    "accepted",
    "working",
    "partial",
    "cancelling",
    "unknown",
  ].includes(order.status);
export const canCancel = (order: OrderRecord) =>
  isWorking(order) &&
  !["unknown", "sending", "cancelling"].includes(order.status);
export const maskAccount = (value: string) =>
  value.length > 4 ? `•••• ${value.slice(-4)}` : "••••";
export function validateAccount(
  draft: AccountDraft,
  accounts: TradingAccount[],
  editingId?: string,
) {
  if (!draft.name.trim()) return "请输入账户名称。";
  if (
    accounts.some(
      (item) => item.id !== editingId && item.name === draft.name.trim(),
    )
  )
    return "账户名称已存在。";
  if (!draft.broker.trim()) return "请输入期货公司或模拟服务名称。";
  if (!draft.accountNumber.trim()) return "请输入资金账号。";
  if (
    accounts.some(
      (item) =>
        item.id !== editingId &&
        item.mode === draft.mode &&
        item.broker === draft.broker.trim() &&
        item.accountNumber === draft.accountNumber.trim(),
    )
  )
    return "该交易账户已添加。";
  if (
    draft.channel === "ctp" &&
    (!draft.frontUrl.trim() || !draft.brokerCode.trim() || !draft.appId.trim())
  )
    return "请填写 CTP 前置地址、柜台代码和 AppID。";
  if (
    draft.channel === "ctp" &&
    !/^tcp:\/\/[^\s/:]+:\d+$/.test(draft.frontUrl.trim())
  )
    return "CTP 前置地址使用 tcp://主机:端口 格式。";
  return "";
}
export function saveAccount(
  workspace: TradingWorkspace,
  account: TradingAccount,
): TradingWorkspace {
  return {
    ...workspace,
    accounts: workspace.accounts.some((item) => item.id === account.id)
      ? workspace.accounts.map((item) =>
          item.id === account.id ? account : item,
        )
      : [...workspace.accounts, account],
  };
}
export function splitClose(exchangeId: string) {
  return exchangeId === "SHFE" || exchangeId === "INE";
}
export function closeAvailability(
  position: PositionSnapshot,
  offset: OrderDraft["offset"],
  orders: OrderRecord[],
) {
  const reserved = orders.filter(
    (order) =>
      order.symbol === position.symbol &&
      order.direction !== position.side &&
      order.offset !== "OPEN" &&
      isWorking(order),
  );
  const today = Math.max(
    0,
    position.today -
      reserved
        .filter((order) => order.offset === "CLOSETODAY")
        .reduce((sum, order) => sum + order.volume - order.filled, 0),
  );
  const yesterday = Math.max(
    0,
    position.yesterday -
      reserved
        .filter((order) => order.offset === "CLOSEYESTERDAY")
        .reduce((sum, order) => sum + order.volume - order.filled, 0),
  );
  if (offset === "CLOSETODAY") return today;
  if (offset === "CLOSEYESTERDAY") return yesterday;
  return Math.max(
    0,
    today +
      yesterday -
      reserved
        .filter((order) => order.offset === "CLOSE")
        .reduce((sum, order) => sum + order.volume - order.filled, 0),
  );
}
export function validateOrder(
  draft: OrderDraft,
  contract: MarketContract,
  account: TradingAccount,
  positions: PositionSnapshot[],
  orders: OrderRecord[],
  readOnly: boolean,
  protection?: TradeProtectionRule,
) {
  if (account.mode !== "preview") return "交易账户未连接，不能提交委托。";
  if (readOnly) return "只读模式下不能提交委托。";
  if (draft.offset === "OPEN" && protection?.allowOpen === false)
    return "当前账户已禁止开仓。";
  if (draft.symbol !== contract.id || contract.kind === "continuous")
    return "请选择可交易的月份合约。";
  const volume = Number(draft.volume);
  const price = Number(draft.price);
  if (!Number.isSafeInteger(volume) || volume < 1)
    return "委托手数必须为正整数。";
  if (protection?.maxVolume != null && volume > protection.maxVolume)
    return `超过单笔最大手数 ${protection.maxVolume} 手。`;
  if (!draft.price.trim() || !Number.isFinite(price) || price <= 0)
    return "请输入有效的限价。";
  if (price < contract.lowerLimit || price > contract.upperLimit)
    return "限价必须位于涨跌停价格范围内。";
  if (
    Math.abs(price / contract.tick - Math.round(price / contract.tick)) > 1e-7
  )
    return `限价必须为最小变动价位 ${contract.tick} 的整数倍。`;
  if (draft.offset === "OPEN") return "";
  if (splitClose(contract.exchangeId) && draft.offset === "CLOSE")
    return "该交易所需要选择平今或平昨。";
  if (!splitClose(contract.exchangeId) && draft.offset !== "CLOSE")
    return "该交易所请选择平仓。";
  const position = positions.find(
    (item) => item.symbol === contract.id && item.side !== draft.direction,
  );
  if (!position || volume > closeAvailability(position, draft.offset, orders))
    return "可平持仓不足，请检查方向、今昨仓和未完成的平仓委托。";
  return "";
}
export function submitPreviewOrder(
  workspace: TradingWorkspace,
  draft: OrderDraft,
  contract: MarketContract,
  positions: PositionSnapshot[],
  id: string,
  time: string,
): TradingWorkspace {
  const account = workspace.accounts.find(
    (item) => item.id === workspace.activeAccountId,
  );
  if (!account) throw new Error("未选择交易账户。");
  if (
    workspace.orders.some(
      (order) => order.id === id && order.accountId === account.id,
    )
  )
    return workspace;
  const issue = validateOrder(
    draft,
    contract,
    account,
    positions,
    workspace.orders.filter((order) => order.accountId === account.id),
    workspace.readOnly,
    workspace.settings?.[account.id]?.protection,
  );
  if (issue) throw new Error(issue);
  const order: OrderRecord = {
    ...draft,
    id,
    accountId: account.id,
    volume: Number(draft.volume),
    price: Number(draft.price),
    filled: 0,
    status: "pending",
    time,
    message: "未发送",
  };
  return {
    ...workspace,
    orders: [order, ...workspace.orders],
    events: [
      {
        id,
        time,
        message: `保存委托 ${contract.code} · ${offsetLabels[draft.offset]} ${draft.volume} 手`,
      },
      ...workspace.events,
    ],
  };
}
export function cancelPreviewOrders(
  workspace: TradingWorkspace,
  ids: string[],
  time: string,
): TradingWorkspace {
  const account = workspace.accounts.find(
    (item) => item.id === workspace.activeAccountId,
  );
  if (account?.mode !== "preview" || workspace.readOnly) return workspace;
  const affected = workspace.orders.filter(
    (item) =>
      item.accountId === account.id && ids.includes(item.id) && canCancel(item),
  );
  if (!affected.length) return workspace;
  return {
    ...workspace,
    orders: workspace.orders.map((item) =>
      affected.includes(item)
        ? {
            ...item,
            status: "cancelled",
            message: "剩余委托已撤销",
          }
        : item,
    ),
    events: [
      {
        id: `cancel-${time}-${affected[0].id}`,
        time,
        message: `撤销 ${affected.length} 笔委托`,
      },
      ...workspace.events,
    ],
  };
}
