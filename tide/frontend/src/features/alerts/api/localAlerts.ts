import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { parseAlertConfig, triggerNotification } from "../model/rules";
import type {
  AlertEvent,
  AlertEventSource,
  NotificationRecord,
  RuleRuntime,
} from "../model/types";

function text(value: unknown): string {
  if (typeof value !== "string" || !value) throw new Error("提醒字段无效。");
  return value;
}
function timestamp(value: unknown): string {
  const time = text(value);
  if (!Number.isFinite(Date.parse(time))) throw new Error("提醒时间无效。");
  return time;
}

function notification(value: unknown): NotificationRecord {
  if (
    !isRecord(value) ||
    !isRecord(value.rule) ||
    typeof value.read !== "boolean" ||
    typeof value.price !== "number" ||
    !Number.isFinite(value.price)
  )
    throw new Error("通知记录无效。");
  const raw = value.rule;
  const rule = parseAlertConfig({
    rules: [
      {
        id: raw.id,
        activationId: raw.activation_id,
        name: raw.name,
        symbol: raw.symbol,
        operator: raw.operator,
        threshold: raw.threshold,
        expiresAt: raw.expires_at,
        enabled: raw.enabled,
      },
    ],
  }).rules[0];
  const record = triggerNotification(rule, {
    kind: "trigger",
    eventId: text(value.event_id),
    ruleId: rule.id,
    activationId: rule.activationId,
    price: value.price,
    occurredAt: timestamp(value.occurred_at),
  });
  if (!record) throw new Error("通知与触发条件不匹配。");
  return { ...record, read: value.read };
}

export function parseAlertSnapshot(
  value: unknown,
): Extract<AlertEvent, { kind: "snapshot" }> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.rules) ||
    !Array.isArray(value.events) ||
    value.rules.length > 500 ||
    value.events.length > 1000 ||
    (value.error !== null && typeof value.error !== "string")
  )
    throw new Error("提醒快照无效。");
  const pairs = value.rules.map((rule): [string, RuleRuntime] => {
    if (!isRecord(rule)) throw new Error("提醒状态无效。");
    const status = rule.status;
    if (
      status !== "waiting" &&
      status !== "monitoring" &&
      status !== "interrupted" &&
      status !== "unavailable" &&
      status !== "triggered"
    )
      throw new Error("未知提醒状态。");
    return [
      text(rule.rule_id),
      { activationId: text(rule.activation_id), status, authoritative: true },
    ];
  });
  return {
    kind: "snapshot",
    rules: Object.fromEntries(pairs),
    notifications: value.events.map(notification),
    error: value.error,
  };
}

export const localAlerts: AlertEventSource = {
  authoritative: true,
  async markRead(ids) {
    await requestJson("/api/v1/alerts/read", {
      method: "POST",
      body: JSON.stringify({ event_ids: ids }),
    });
  },
  subscribe(receive) {
    let stopped = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let delay = 1000;
    const connect = () => {
      if (stopped) return;
      const url = new URL("/api/v1/alerts/stream", window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const current = new WebSocket(url);
      socket = current;
      let sequence = 0;
      let lastMessage = Date.now();
      current.onopen = () => {
        if (socket !== current) return;
        heartbeat = setInterval(() => {
          if (Date.now() - lastMessage > 25000) current.close();
        }, 5000);
      };
      current.onmessage = (event: MessageEvent<string>) => {
        if (stopped || socket !== current) return;
        try {
          const message: unknown = JSON.parse(event.data);
          if (!isRecord(message) || message.sequence !== sequence + 1)
            throw new Error("提醒事件序号无效。");
          sequence++;
          if (message.type === "snapshot") receive(parseAlertSnapshot(message));
          else if (message.type !== "heartbeat")
            throw new Error("提醒事件类型无效。");
          lastMessage = Date.now();
          delay = 1000;
        } catch {
          receive({
            kind: "connection",
            error: "提醒数据无效，正在重新连接。",
          });
          current.close(1002);
        }
      };
      current.onerror = () => current.close();
      current.onclose = (event) => {
        if (stopped || socket !== current) return;
        clearInterval(heartbeat);
        socket = null;
        receive({
          kind: "connection",
          error:
            event.code === 1008
              ? "请通过本地启动入口重新打开 TIDE。"
              : "提醒连接已中断。",
        });
        if (event.code !== 1008) {
          timer = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 10000);
        }
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(heartbeat);
      socket?.close();
      socket = null;
    };
  },
};
