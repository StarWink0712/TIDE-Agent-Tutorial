import { expect, test } from "vitest";
import { mockTradingPreview as preview } from "../../../mocks/trading";
import { mockMarketData } from "../../../mocks/marketDataSource";
import {
  dailyLossMessage,
  defaultTradingSettings,
  preferencePrice,
  validateTradingSettings,
} from "./protection";
import { closeAvailability, submitPreviewOrder, canCancel } from "./trading";
import {
  applyTradingSampleEvent,
  expireConditions,
  validateCondition,
} from "./conditions";
import { buildAccountMarks } from "./accountMarks";
import type {
  ConditionalOrder,
  TradingWorkspace,
  TradingSampleEvent,
} from "./types";

const contract = mockMarketData.contracts.find(
  (item) => item.id === "SHFE.cu2701",
);
if (!contract) throw new Error("Missing copper fixture");
const settings = defaultTradingSettings();
const rule: ConditionalOrder = {
  id: "exit",
  activationId: "a1",
  accountId: "preview",
  name: "铜止损",
  draft: {
    symbol: contract.id,
    direction: "SELL",
    offset: "CLOSEYESTERDAY",
    price: String(contract.price),
    volume: "3",
  },
  triggers: [{ operator: "lte", price: contract.price, label: "止损" }],
  positionId: "cu-long",
  expiresAt: "2030-01-01T15:00:00+08:00",
  status: "pending",
  triggerPrice: null,
  triggeredAt: null,
  orderId: null,
  message: "",
};
const initial = (): TradingWorkspace => ({
  accounts: [preview.account],
  activeAccountId: "preview",
  orders: structuredClone(preview.orders),
  readOnly: false,
  events: [],
  settings: { preview: structuredClone(settings) },
  conditions: [structuredClone(rule)],
});
const event = (
  action: "monitor" | "trigger" | "create-order" | "fail",
  changes: Partial<Extract<TradingSampleEvent, { type: "condition" }>> = {},
): TradingSampleEvent => ({
  type: "condition",
  accountId: "preview",
  conditionId: "exit",
  activationId: "a1",
  action,
  at: "2029-01-01T10:00:00+08:00",
  price: contract.price,
  ...changes,
});
const apply = (state: TradingWorkspace, action: TradingSampleEvent) =>
  applyTradingSampleEvent(
    state,
    action,
    mockMarketData.contracts,
    preview.positions,
  );

test("preferences fill the requested book side, round ticks and never substitute missing quotes", () => {
  const book = mockMarketData.getOrderBook(contract);
  expect(
    preferencePrice(contract, book, "BUY", {
      ...settings.preferences,
      priceSource: "opponent",
      offsetTicks: 2,
    }),
  ).toBe(
    String(
      book.asks.find((item) => item.level === 1)!.price + 2 * contract.tick,
    ),
  );
  expect(
    preferencePrice(contract, { asks: [], bids: [] }, "BUY", {
      ...settings.preferences,
      priceSource: "opponent",
    }),
  ).toBe("");
  expect(
    validateTradingSettings({
      ...settings,
      preferences: { ...settings.preferences, defaultVolume: 0 },
    }),
  ).toContain("正整数");
  expect(
    validateTradingSettings({
      ...settings,
      protection: { ...settings.protection, maxVolume: 1.5 },
    }),
  ).toContain("正整数");
  expect(
    dailyLossMessage(
      { ...preview.funds, closeProfit: -10000 },
      {
        ...settings,
        protection: { ...settings.protection, dailyLossWarning: 100 },
      },
    ),
  ).toContain("仅提醒");
});
test("submission is idempotent and rechecks the latest account limits", () => {
  const state = initial();
  const next = submitPreviewOrder(
    state,
    rule.draft,
    contract,
    preview.positions,
    "same",
    "10:00:00",
  );
  expect(
    submitPreviewOrder(
      next,
      rule.draft,
      contract,
      preview.positions,
      "same",
      "10:00:01",
    ),
  ).toBe(next);
  expect(() =>
    submitPreviewOrder(
      {
        ...state,
        settings: {
          preview: {
            ...settings,
            protection: { ...settings.protection, maxVolume: 2 },
          },
        },
      },
      rule.draft,
      contract,
      preview.positions,
      "cap",
      "10:00:00",
    ),
  ).toThrow("最大手数");
  expect(() =>
    submitPreviewOrder(
      {
        ...state,
        settings: {
          preview: {
            ...settings,
            protection: { ...settings.protection, allowOpen: false },
          },
        },
      },
      { ...rule.draft, offset: "OPEN" },
      contract,
      preview.positions,
      "open",
      "10:00:00",
    ),
  ).toThrow("禁止开仓");
});
test("sending, cancelling and unknown close orders reserve quantity without blind cancellation", () => {
  for (const status of ["sending", "cancelling", "unknown"] as const) {
    const order = {
      ...preview.orders[0],
      direction: "SELL" as const,
      offset: "CLOSEYESTERDAY" as const,
      volume: 3,
      filled: 1,
      status,
    };
    expect(
      closeAvailability(preview.positions[0], "CLOSEYESTERDAY", [order]),
    ).toBe(1);
    expect(canCancel(order)).toBe(false);
  }
});
test("conditions separate monitoring, triggering and order generation without fabricating fills", () => {
  const snapshot = structuredClone(preview);
  let state = apply(initial(), event("monitor"));
  expect(state.conditions?.[0].status).toBe("monitoring");
  state = apply(state, event("trigger"));
  expect(state.conditions?.[0].status).toBe("triggering");
  expect(state.orders).toHaveLength(5);
  state = apply(state, event("create-order"));
  expect(state.conditions?.[0].status).toBe("generated");
  expect(state.orders[0]).toMatchObject({
    filled: 0,
    status: "pending",
    volume: 3,
  });
  expect(apply(state, event("create-order"))).toBe(state);
  expect(preview).toEqual(snapshot);
});
test("stale activation, late events, paused rules and real accounts cannot trigger", () => {
  const state = initial();
  expect(apply(state, event("monitor", { activationId: "old" }))).toBe(state);
  const paused = {
    ...state,
    conditions: [{ ...rule, status: "paused" as const }],
  };
  expect(apply(paused, event("trigger"))).toBe(paused);
  const monitored = apply(state, event("monitor"));
  expect(
    apply(monitored, event("fail", { at: "2028-01-01T10:00:00+08:00" })),
  ).toBe(monitored);
  const real = {
    ...state,
    accounts: [{ ...preview.account, mode: "live" as const }],
  };
  expect(apply(real, event("monitor"))).toBe(real);
  expect(
    expireConditions(state, Date.parse(rule.expiresAt)).conditions?.[0].status,
  ).toBe("expired");
});
test("generation rechecks readonly, limits and changed closing availability", () => {
  const ready = apply(apply(initial(), event("monitor")), event("trigger"));
  expect(
    apply({ ...ready, readOnly: true }, event("create-order")).conditions?.[0]
      .message,
  ).toContain("只读");
  const reserved = submitPreviewOrder(
    ready,
    rule.draft,
    contract,
    preview.positions,
    "other-close",
    "10:00:00",
  );
  expect(
    apply(reserved, event("create-order")).conditions?.[0].message,
  ).toContain("可平持仓不足");
  expect(
    validateCondition(
      {
        ...rule,
        triggers: [
          { operator: "gte", price: 78000, label: "止盈" },
          { operator: "lte", price: 79000, label: "止损" },
        ],
      },
      initial(),
      contract,
      preview.positions,
      0,
    ),
  ).toContain("小于");
});
test("chart marks are isolated by account, symbol and category", () => {
  expect(
    buildAccountMarks(undefined, preview.orders, "live", contract.id, settings),
  ).toEqual([]);
  const marks = buildAccountMarks(
    preview,
    preview.orders,
    "preview",
    contract.id,
    settings,
  );
  expect(marks.some((mark) => mark.kind === "position")).toBe(true);
  expect(marks.filter((mark) => mark.kind === "order")).toHaveLength(1);
  expect(
    buildAccountMarks(preview, preview.orders, "preview", contract.id, {
      ...settings,
      markers: { positions: false, orders: false, trades: false },
    }),
  ).toEqual([]);
});
