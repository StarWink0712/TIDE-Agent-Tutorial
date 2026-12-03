export interface AlertContract {
  id: string;
  name: string;
  code: string;
  kind: string;
  price: number;
  tick: number;
  decimals: number;
  underlyingId?: string;
}
export interface AlertRule {
  id: string;
  activationId: string;
  name: string;
  symbol: string;
  operator: "gte" | "lte";
  threshold: number;
  expiresAt: string;
  enabled: boolean;
}
export interface AlertConfig {
  rules: AlertRule[];
}
export type NotificationTarget =
  | { kind: "market"; symbol: string }
  | { kind: "trade"; accountId: string; orderId: string; symbol: string }
  | { kind: "assistant"; conversationId: string };
export interface TriggerSnapshot {
  ruleId: string;
  activationId: string;
  name: string;
  symbol: string;
  operator: AlertRule["operator"];
  threshold: number;
  price: number;
}
export interface NotificationRecord {
  eventId: string;
  category: "market" | "trade" | "assistant";
  occurredAt: string;
  title: string;
  summary: string;
  target: NotificationTarget;
  read: boolean;
  trigger?: TriggerSnapshot;
}
export type AlertEvent =
  | {
      kind: "snapshot";
      rules: Record<string, RuleRuntime>;
      notifications: NotificationRecord[];
      error: string | null;
    }
  | { kind: "connection"; error: string }
  | {
      kind: "monitor";
      ruleId: string;
      activationId: string;
      status: "monitoring" | "interrupted";
    }
  | {
      kind: "trigger";
      eventId: string;
      ruleId: string;
      activationId: string;
      price: number;
      occurredAt: string;
    }
  | {
      kind: "notification";
      notification: Omit<NotificationRecord, "read" | "trigger">;
    };
export interface AlertEventSource {
  authoritative?: boolean;
  markRead?(ids: string[]): Promise<void>;
  subscribe(receive: (event: AlertEvent) => void): () => void;
}
export interface AlertAvailability {
  connected: boolean;
  interrupted: boolean;
  freshness?: "waiting" | "fresh" | "stale";
  session?: "open" | "closed" | "no-updates";
}
export interface RuleRuntime {
  authoritative?: boolean;
  activationId: string;
  status:
    "waiting" | "monitoring" | "interrupted" | "unavailable" | "triggered";
}
