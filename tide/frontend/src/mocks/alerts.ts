import type {
  AlertEvent,
  AlertRule,
  NotificationRecord,
} from "../features/alerts/model/types";

export const mockAlertRule: AlertRule = {
  id: "copper-alert",
  activationId: "copper-activation",
  name: "沪铜关注价",
  symbol: "SHFE.cu2701",
  operator: "gte",
  threshold: 78500,
  expiresAt: "2099-12-01T15:00:00+08:00",
  enabled: true,
};
export const mockTrigger: Extract<AlertEvent, { kind: "trigger" }> = {
  kind: "trigger",
  eventId: "copper-hit",
  ruleId: mockAlertRule.id,
  activationId: mockAlertRule.activationId,
  occurredAt: "2026-12-01T10:20:00+08:00",
  price: 78510,
};
export const mockNotifications: NotificationRecord[] = [
  {
    eventId: "trade-reject",
    category: "trade",
    occurredAt: "2026-11-30T14:55:00+08:00",
    title: "委托已受理",
    summary: "沪铜 cu2701 · 买入开仓 1 手，委托价 76,000",
    target: {
      kind: "trade",
      accountId: "preview",
      symbol: "SHFE.cu2701",
      orderId: "P-1005",
    },
    read: false,
  },
  {
    eventId: "assistant-unavailable",
    category: "assistant",
    occurredAt: "2026-11-30T14:54:00+08:00",
    title: "研究任务已停止",
    summary: "服务连接中断",
    target: { kind: "assistant", conversationId: "missing-conversation" },
    read: false,
  },
];
export function createAlertTestSource() {
  const listeners = new Set<(event: AlertEvent) => void>();
  return {
    subscribe(receive: (event: AlertEvent) => void) {
      listeners.add(receive);
      return () => {
        listeners.delete(receive);
      };
    },
    emit(event: AlertEvent) {
      listeners.forEach((receive) => receive(event));
    },
  };
}
