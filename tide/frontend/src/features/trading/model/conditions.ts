import type { MarketContract } from "../../market/api/types";
import type {
  ConditionalOrder,
  PositionSnapshot,
  TradingSampleEvent,
  TradingWorkspace,
} from "./types";
import { submitPreviewOrder, validateOrder, isWorking } from "./trading";

export const conditionLabels = {
  draft: "草稿",
  pending: "待监控",
  monitoring: "监控中",
  paused: "暂停",
  triggering: "触发处理中",
  generated: "已产生委托",
  failed: "失败",
  expired: "已过期",
};
export const conditionEditable = (rule: ConditionalOrder) =>
  ["draft", "pending", "paused", "failed", "expired"].includes(rule.status);
export function expireConditions(
  workspace: TradingWorkspace,
  now: number,
): TradingWorkspace {
  const rules = workspace.conditions || [];
  if (
    !rules.some(
      (rule) =>
        ["pending", "monitoring", "paused"].includes(rule.status) &&
        Date.parse(rule.expiresAt) <= now,
    )
  )
    return workspace;
  return {
    ...workspace,
    conditions: rules.map((rule) =>
      ["pending", "monitoring", "paused"].includes(rule.status) &&
      Date.parse(rule.expiresAt) <= now
        ? { ...rule, status: "expired", message: "已超过截止时间" }
        : rule,
    ),
  };
}
export function validateCondition(
  rule: ConditionalOrder,
  workspace: TradingWorkspace,
  contract: MarketContract,
  positions: PositionSnapshot[],
  now: number,
) {
  if (rule.accountId !== workspace.activeAccountId)
    return "账户已切换，请重新填写。";
  if (!rule.name.trim() || rule.name.trim().length > 40)
    return "条件名称需为 1–40 个字。";
  if (
    !Number.isFinite(Date.parse(rule.expiresAt)) ||
    Date.parse(rule.expiresAt) <= now
  )
    return "截止时间必须晚于当前时间。";
  if (rule.triggers.length < 1 || rule.triggers.length > 2)
    return "请选择价格触发条件。";
  for (const trigger of rule.triggers) {
    if (
      !Number.isFinite(trigger.price) ||
      trigger.price <= 0 ||
      trigger.price < contract.lowerLimit ||
      trigger.price > contract.upperLimit ||
      Math.abs(
        trigger.price / contract.tick -
          Math.round(trigger.price / contract.tick),
      ) > 1e-7
    )
      return "触发价需符合最小变动价位及涨跌停范围。";
  }
  if (rule.triggers.length === 2) {
    const above = rule.triggers.find((item) => item.operator === "gte");
    const below = rule.triggers.find((item) => item.operator === "lte");
    if (!above || !below || below.price >= above.price)
      return "双向退出的下方触发价必须小于上方触发价。";
  }
  if (rule.positionId) {
    const position = positions.find(
      (item) =>
        item.id === rule.positionId && item.symbol === rule.draft.symbol,
    );
    if (
      !position ||
      position.side === rule.draft.direction ||
      rule.draft.offset === "OPEN"
    )
      return "关联持仓或平仓方向不匹配。";
  }
  const account = workspace.accounts.find((item) => item.id === rule.accountId);
  if (!account) return "账户不存在。";
  return validateOrder(
    rule.draft,
    contract,
    account,
    positions,
    workspace.orders.filter((item) => item.accountId === account.id),
    workspace.readOnly,
    workspace.settings?.[account.id]?.protection,
  );
}
export function applyTradingSampleEvent(
  workspace: TradingWorkspace,
  event: TradingSampleEvent,
  contracts: MarketContract[],
  positions: PositionSnapshot[],
): TradingWorkspace {
  const account = workspace.accounts.find(
    (item) => item.id === event.accountId,
  );
  if (account?.mode !== "preview" || !Number.isFinite(Date.parse(event.at)))
    return workspace;
  if (event.type === "order") {
    const order = workspace.orders.find(
      (item) => item.id === event.orderId && item.accountId === event.accountId,
    );
    if (!order || !isWorking(order) || order.status === "unknown")
      return workspace;
    const allowed =
      (event.status === "sending" && order.status === "pending") ||
      (event.status === "accepted" && order.status === "sending") ||
      (event.status === "cancelling" &&
        ["accepted", "working", "partial"].includes(order.status)) ||
      (event.status === "cancelled" && order.status === "cancelling") ||
      ["unknown", "rejected"].includes(event.status);
    return allowed
      ? {
          ...workspace,
          orders: workspace.orders.map((item) =>
            item === order
              ? { ...item, status: event.status, message: "已收到委托状态更新" }
              : item,
          ),
        }
      : workspace;
  }
  const rule = workspace.conditions?.find(
    (item) =>
      item.id === event.conditionId &&
      item.accountId === event.accountId &&
      item.activationId === event.activationId,
  );
  if (
    !rule ||
    ["draft", "paused", "generated", "failed", "expired"].includes(rule.status)
  )
    return workspace;
  if (rule.lastEventAt && Date.parse(event.at) < Date.parse(rule.lastEventAt))
    return workspace;
  const replace = (
    next: ConditionalOrder,
    current = workspace,
  ): TradingWorkspace => ({
    ...current,
    conditions: (current.conditions || []).map((item) =>
      item.id === rule.id ? { ...next, lastEventAt: event.at } : item,
    ),
  });
  if (
    Date.parse(event.at) >= Date.parse(rule.expiresAt) &&
    rule.status !== "triggering"
  )
    return replace({ ...rule, status: "expired", message: "已超过截止时间" });
  if (event.action === "monitor" && rule.status === "pending")
    return replace({ ...rule, status: "monitoring", message: "" });
  if (event.action === "fail")
    return replace({
      ...rule,
      status: "failed",
      message: "条件执行服务未完成本次处理",
    });
  if (event.action === "trigger" && rule.status === "monitoring") {
    const price = event.price;
    if (
      price === undefined ||
      !Number.isFinite(price) ||
      !rule.triggers.some((item) =>
        item.operator === "gte" ? price >= item.price : price <= item.price,
      )
    )
      return workspace;
    return replace({
      ...rule,
      status: "triggering",
      triggerPrice: price,
      triggeredAt: event.at,
      message: "等待生成委托",
    });
  }
  if (event.action !== "create-order" || rule.status !== "triggering")
    return workspace;
  const contract = contracts.find((item) => item.id === rule.draft.symbol);
  if (!contract)
    return replace({ ...rule, status: "failed", message: "合约当前不可用" });
  const scoped = {
    ...workspace,
    activeAccountId: account.id,
    readOnly:
      account.id === workspace.activeAccountId
        ? workspace.readOnly
        : workspace.settings?.[account.id]?.readOnly || false,
  };
  const issue = validateCondition(
    rule,
    scoped,
    contract,
    positions,
    Date.parse(event.at),
  );
  if (issue) return replace({ ...rule, status: "failed", message: issue });
  const orderId = `condition-${rule.id}-${rule.activationId}`;
  const next = submitPreviewOrder(
    scoped,
    rule.draft,
    contract,
    positions,
    orderId,
    event.at,
  );
  return replace(
    { ...rule, status: "generated", orderId, message: "已生成待发送委托" },
    {
      ...next,
      activeAccountId: workspace.activeAccountId,
      readOnly: workspace.readOnly,
    },
  );
}
