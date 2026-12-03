import { expect, test } from "vitest";
import { mockTradingPreview } from "../../../mocks/trading";
import { mockMarketData } from "../../../mocks/marketDataSource";
import {
  cancelPreviewOrders,
  closeAvailability,
  emptyAccountDraft,
  saveAccount,
  submitPreviewOrder,
  validateAccount,
  validateOrder,
} from "./trading";
import type { OrderDraft, TradingWorkspace } from "./types";
import type { OrderRecord } from "./types";

const copper = mockMarketData.contracts.find(
  (item) => item.id === "SHFE.cu2701",
);
if (!copper) throw new Error("Missing copper fixture");
const order: OrderDraft = {
  symbol: copper.id,
  direction: "BUY",
  offset: "OPEN",
  price: String(copper.price),
  volume: "1",
};
const preview = mockTradingPreview;
const workspace: TradingWorkspace = {
  accounts: [preview.account],
  activeAccountId: preview.account.id,
  orders: preview.orders,
  readOnly: false,
  events: [],
};

test("unknown close outcomes retain position reservations and cannot be blindly cancelled", () => {
  const unknown: OrderRecord = {
    ...preview.orders[0],
    id: "unknown-close",
    direction: "SELL",
    offset: "CLOSEYESTERDAY",
    volume: 3,
    filled: 0,
    status: "unknown",
  };
  const uncertain = { ...workspace, orders: [unknown] };
  expect(
    closeAvailability(preview.positions[0], "CLOSEYESTERDAY", uncertain.orders),
  ).toBe(0);
  expect(cancelPreviewOrders(uncertain, [unknown.id], "15:00:00")).toBe(
    uncertain,
  );
});

test("account configurations validate identity, uniqueness and CTP fields", () => {
  const draft = {
    ...emptyAccountDraft,
    name: "My account",
    broker: "My broker",
    accountNumber: "12345",
  };
  expect(validateAccount(draft, [])).toBe("");
  expect(validateAccount(emptyAccountDraft, [])).not.toBe("");
  const existing = { ...draft, id: "test" };
  expect(validateAccount(draft, [existing])).not.toBe("");
  expect(
    validateAccount({ ...draft, name: "Another name" }, [existing]),
  ).not.toBe("");
  expect(validateAccount(draft, [existing], existing.id)).toBe("");
  expect(validateAccount({ ...draft, channel: "ctp" }, [])).not.toBe("");
  expect(
    validateAccount(
      {
        ...draft,
        channel: "ctp",
        frontUrl: "tcp://localhost:1234",
        brokerCode: "broker",
        appId: "app",
      },
      [],
    ),
  ).toBe("");
  expect(saveAccount(workspace, existing).accounts).toHaveLength(2);
  expect(workspace.accounts).toHaveLength(1);
});

test("order checks enforce price steps, limits, quantity and tradable contracts", () => {
  const validate = (changes: Partial<OrderDraft>) =>
    validateOrder(
      { ...order, ...changes },
      copper,
      preview.account,
      preview.positions,
      preview.orders,
      false,
    );
  expect(validate({})).toBe("");
  expect(validate({ volume: "0" })).not.toBe("");
  expect(validate({ volume: "1.2" })).not.toBe("");
  expect(validate({ price: "NaN" })).not.toBe("");
  expect(validate({ price: String(copper.price + 1) })).toContain(
    "最小变动价位",
  );
  expect(validate({ price: String(copper.upperLimit + 10) })).toContain(
    "涨跌停",
  );
  expect(
    validateOrder(
      order,
      { ...copper, kind: "continuous" },
      preview.account,
      [],
      [],
      false,
    ),
  ).toContain("月份合约");
});

test("live, simulation and read-only modes cannot create preview orders", () => {
  expect(validateOrder(order, copper, preview.account, [], [], true)).toContain(
    "只读",
  );
  for (const mode of ["live", "simulation"] as const) {
    const account = { ...preview.account, mode };
    const locked = { ...workspace, accounts: [account] };
    expect(() =>
      submitPreviewOrder(locked, order, copper, [], "blocked", "12:00:00"),
    ).toThrow("未连接");
    expect(cancelPreviewOrders(locked, ["P-1005"], "12:00:00")).toBe(locked);
  }
});

test("closing respects direction, today/yesterday and pending close reservations", () => {
  const close: OrderDraft = {
    ...order,
    direction: "SELL",
    offset: "CLOSEYESTERDAY",
    volume: "3",
  };
  const submitted = submitPreviewOrder(
    workspace,
    close,
    copper,
    preview.positions,
    "close-1",
    "14:56:00",
  );
  expect(
    closeAvailability(preview.positions[0], "CLOSEYESTERDAY", submitted.orders),
  ).toBe(0);
  expect(
    closeAvailability(preview.positions[0], "CLOSETODAY", submitted.orders),
  ).toBe(2);
  expect(() =>
    submitPreviewOrder(
      submitted,
      close,
      copper,
      preview.positions,
      "close-2",
      "14:57:00",
    ),
  ).toThrow("可平持仓不足");
  expect(
    validateOrder(
      { ...close, offset: "CLOSE" },
      copper,
      preview.account,
      preview.positions,
      [],
      false,
    ),
  ).toContain("平今或平昨");
  const cancelled = cancelPreviewOrders(submitted, ["close-1"], "14:58:00");
  expect(
    closeAvailability(preview.positions[0], "CLOSEYESTERDAY", cancelled.orders),
  ).toBe(3);
});

test("preview submissions never fabricate fills or mutate funds and positions", () => {
  const submitted = submitPreviewOrder(
    workspace,
    order,
    copper,
    preview.positions,
    "new",
    "14:56:00",
  );
  expect(submitted.orders[0]).toMatchObject({
    status: "pending",
    filled: 0,
    accountId: "preview",
  });
  expect(submitted.events).toHaveLength(1);
  expect(workspace.orders).toHaveLength(5);
  expect(preview.positions[0].today).toBe(2);
  const cancelled = cancelPreviewOrders(
    submitted,
    ["P-1004", "P-1003"],
    "14:57:00",
  );
  expect(cancelled.orders.find((item) => item.id === "P-1004")).toMatchObject({
    status: "cancelled",
    filled: 2,
  });
  expect(cancelled.orders.find((item) => item.id === "P-1003")?.status).toBe(
    "filled",
  );
});
