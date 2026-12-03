import { configName, isRecord } from "../../../shared/lib/configValidation";
import type {
  AlertConfig,
  AlertContract,
  AlertRule,
  AlertAvailability,
  RuleRuntime,
  AlertEvent,
  NotificationRecord,
} from "./types";

export const ruleStatusLabels = {
  waiting: "待监控",
  monitoring: "监控中",
  paused: "已暂停",
  triggered: "已触发",
  expired: "已过期",
  interrupted: "数据中断",
  closed: "休市",
  unavailable: "合约不可用",
};
export const conditionLabel = (operator: AlertRule["operator"]) =>
  operator === "gte" ? "达到或高于" : "达到或低于";
export function defaultAlertConfig(): AlertConfig {
  return { rules: [] };
}
export function parseAlertConfig(value: unknown): AlertConfig {
  if (!isRecord(value) || !Array.isArray(value.rules))
    throw new Error("提醒规则配置格式不正确。");
  const rules = value.rules.map((item): AlertRule => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.activationId !== "string" ||
      !item.activationId ||
      typeof item.symbol !== "string" ||
      !item.symbol ||
      (item.operator !== "gte" && item.operator !== "lte") ||
      typeof item.threshold !== "number" ||
      !Number.isFinite(item.threshold) ||
      typeof item.expiresAt !== "string" ||
      !Number.isFinite(Date.parse(item.expiresAt)) ||
      typeof item.enabled !== "boolean"
    )
      throw new Error("提醒规则字段不正确。");
    return {
      id: item.id,
      activationId: item.activationId,
      name: configName(item.name, "提醒名称"),
      symbol: item.symbol,
      operator: item.operator,
      threshold: item.threshold,
      expiresAt: item.expiresAt,
      enabled: item.enabled,
    };
  });
  if (new Set(rules.map((rule) => rule.id)).size !== rules.length)
    throw new Error("提醒规则 ID 重复。");
  return { rules };
}
export function validAlertPrice(price: number, contract: AlertContract) {
  return (
    Number.isFinite(price) &&
    Math.abs(price / contract.tick - Math.round(price / contract.tick)) <
      1e-6 &&
    Number(price.toFixed(contract.decimals)) === price
  );
}
export function validateRule(
  rule: AlertRule,
  contracts: AlertContract[],
  now: number,
) {
  if (!rule.name.trim() || rule.name.trim().length > 40)
    return "提醒名称需为 1–40 个字。";
  const contract = contracts.find(
    (item) => item.id === rule.symbol && item.kind === "future",
  );
  if (!contract) return "请选择具体月份合约。";
  if (!validAlertPrice(rule.threshold, contract))
    return `价格需符合 ${contract.tick} 的最小变动价位，最多 ${contract.decimals} 位小数。`;
  if (
    !Number.isFinite(Date.parse(rule.expiresAt)) ||
    Date.parse(rule.expiresAt) <= now
  )
    return "请选择晚于当前时间的截止时间。";
  return "";
}
export function ruleStatus(
  rule: AlertRule,
  runtime: RuleRuntime | undefined,
  availability: AlertAvailability,
  now: number,
  contract?: AlertContract,
) {
  const current =
    runtime?.activationId === rule.activationId ? runtime : undefined;
  if (current?.status === "triggered") return "triggered";
  if (Date.parse(rule.expiresAt) <= now) return "expired";
  if (!rule.enabled) return "paused";
  if (current?.authoritative) return current.status;
  if (
    !contract ||
    contract.kind !== "future" ||
    !validAlertPrice(rule.threshold, contract)
  )
    return "unavailable";
  if (
    availability.interrupted ||
    current?.status === "interrupted" ||
    availability.freshness === "stale"
  )
    return "interrupted";
  if (!availability.connected)
    return current?.status === "monitoring" ? "interrupted" : "waiting";
  if (availability.session === "closed") return "closed";
  if (availability.freshness !== "fresh" || !current) return "waiting";
  return current.status;
}
export function triggerNotification(
  rule: AlertRule,
  event: Extract<AlertEvent, { kind: "trigger" }>,
): NotificationRecord | null {
  if (
    !rule.enabled ||
    rule.id !== event.ruleId ||
    rule.activationId !== event.activationId ||
    !Number.isFinite(event.price) ||
    !Number.isFinite(Date.parse(event.occurredAt)) ||
    Date.parse(event.occurredAt) > Date.parse(rule.expiresAt)
  )
    return null;
  if (
    rule.operator === "gte"
      ? event.price < rule.threshold
      : event.price > rule.threshold
  )
    return null;
  return {
    eventId: event.eventId,
    category: "market",
    occurredAt: event.occurredAt,
    title: rule.name,
    summary: `${rule.symbol} 最新价 ${conditionLabel(rule.operator)} ${rule.threshold}`,
    target: { kind: "market", symbol: rule.symbol },
    read: false,
    trigger: {
      ruleId: rule.id,
      activationId: rule.activationId,
      name: rule.name,
      symbol: rule.symbol,
      operator: rule.operator,
      threshold: rule.threshold,
      price: event.price,
    },
  };
}
export function dateInputValue(value: string | number) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
  return parts.replace(" ", "T");
}
