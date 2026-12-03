export type AccountMode = "preview" | "simulation" | "live";
export interface TradingAccount {
  id: string;
  name: string;
  mode: AccountMode;
  broker: string;
  accountNumber: string;
  channel: "relay" | "ctp";
  frontUrl: string;
  brokerCode: string;
  appId: string;
}
export type AccountDraft = Omit<TradingAccount, "id" | "mode"> & {
  mode: "simulation" | "live";
};
export interface FundsSnapshot {
  tradingDay: string;
  updatedAt: string;
  equity: number | null;
  available: number | null;
  margin: number | null;
  frozen: number | null;
  positionProfit: number | null;
  closeProfit: number | null;
  commission: number | null;
  deposit: number | null;
  withdraw: number | null;
}
export interface PositionSnapshot {
  id: string;
  symbol: string;
  name: string;
  side: "BUY" | "SELL";
  today: number;
  yesterday: number;
  openPrice: number;
  settlementPrice: number;
  lastPrice: number;
  profit: number;
  margin: number;
}
export type Offset = "OPEN" | "CLOSE" | "CLOSETODAY" | "CLOSEYESTERDAY";
export interface OrderDraft {
  symbol: string;
  direction: "BUY" | "SELL";
  offset: Offset;
  price: string;
  volume: string;
}
export type OrderStatus =
  | "pending"
  | "sending"
  | "accepted"
  | "cancelling"
  | "working"
  | "partial"
  | "filled"
  | "cancelled"
  | "rejected"
  | "unknown";
export interface OrderRecord {
  id: string;
  accountId: string;
  symbol: string;
  direction: "BUY" | "SELL";
  offset: Offset;
  price: number;
  volume: number;
  filled: number;
  status: OrderStatus;
  time: string;
  message: string;
}
export interface TradeRecord {
  id: string;
  orderId: string;
  symbol: string;
  direction: "BUY" | "SELL";
  offset: Offset;
  price: number;
  volume: number;
  time: string;
}
export interface SettlementSnapshot {
  date: string;
  equity: number;
  profit: number;
  commission: number;
  text: string;
}
export interface TradingPreview {
  account: TradingAccount;
  funds: FundsSnapshot;
  positions: PositionSnapshot[];
  orders: OrderRecord[];
  trades: TradeRecord[];
  settlements: SettlementSnapshot[];
}
export interface TradingWorkspace {
  accounts: TradingAccount[];
  activeAccountId: string;
  orders: OrderRecord[];
  readOnly: boolean;
  events: { id: string; time: string; message: string }[];
  settings?: Record<string, AccountTradingSettings>;
  conditions?: ConditionalOrder[];
}
export interface TradingPreferences {
  defaultVolume: number;
  priceSource: "last" | "opponent" | "own";
  offsetTicks: number;
}
export interface TradeProtectionRule {
  allowOpen: boolean;
  maxVolume: number | null;
  dailyLossWarning: number | null;
}
export interface AccountTradingSettings {
  readOnly: boolean;
  preferences: TradingPreferences;
  protection: TradeProtectionRule;
  markers: { positions: boolean; orders: boolean; trades: boolean };
}
export type ConditionStatus =
  | "draft"
  | "pending"
  | "monitoring"
  | "paused"
  | "triggering"
  | "generated"
  | "failed"
  | "expired";
export interface PriceTrigger {
  operator: "gte" | "lte";
  price: number;
  label: "价格条件" | "止盈" | "止损";
}
export interface ConditionalOrder {
  lastEventAt?: string;
  id: string;
  activationId: string;
  accountId: string;
  name: string;
  draft: OrderDraft;
  triggers: PriceTrigger[];
  positionId: string | null;
  expiresAt: string;
  status: ConditionStatus;
  triggerPrice: number | null;
  triggeredAt: string | null;
  orderId: string | null;
  message: string;
}
export type TradingSampleEvent =
  | {
      type: "condition";
      accountId: string;
      conditionId: string;
      activationId: string;
      action: "monitor" | "trigger" | "create-order" | "fail";
      at: string;
      price?: number;
    }
  | {
      type: "order";
      accountId: string;
      orderId: string;
      status:
        | "sending"
        | "accepted"
        | "cancelling"
        | "cancelled"
        | "unknown"
        | "rejected";
      at: string;
    };
export interface TradingSampleSource {
  subscribe(receive: (event: TradingSampleEvent) => void): () => void;
}
