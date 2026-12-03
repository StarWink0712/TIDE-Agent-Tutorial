import { expect, it } from "vitest";
import {
  parseAlertConfig,
  ruleStatus,
  triggerNotification,
  validateRule,
  validAlertPrice,
} from "./rules";
import { mockAlertRule, mockTrigger } from "../../../mocks/alerts";
import { mockMarketData } from "../../../mocks/marketDataSource";

const copper = mockMarketData.contracts.find(
  (item) => item.id === mockAlertRule.symbol,
);
if (!copper) throw new Error("Missing copper fixture");
const now = Date.parse("2026-12-01T10:00:00+08:00");
const connected = {
  connected: true,
  interrupted: false,
  freshness: "fresh" as const,
};
const active = {
  activationId: mockAlertRule.activationId,
  status: "monitoring" as const,
};
it("validates finite tick-aligned prices, future deadlines and month contracts", () => {
  expect(validateRule(mockAlertRule, mockMarketData.contracts, now)).toBe("");
  expect(validAlertPrice(78501, copper)).toBe(false);
  expect(validAlertPrice(NaN, copper)).toBe(false);
  expect(validAlertPrice(Infinity, copper)).toBe(false);
  expect(
    validateRule(
      { ...mockAlertRule, expiresAt: new Date(now).toISOString() },
      [copper],
      now,
    ),
  ).toContain("截止时间");
  expect(
    validateRule(
      { ...mockAlertRule, symbol: "KQ.m@SHFE.cu" },
      mockMarketData.contracts,
      now,
    ),
  ).toContain("月份合约");
  expect(
    validateRule({ ...mockAlertRule, name: " " }, [copper], now),
  ).toContain("名称");
  const fractional = { ...copper, tick: 0.2, decimals: 1 };
  expect(validAlertPrice(3928.6, fractional)).toBe(true);
  expect(validAlertPrice(3928.61, fractional)).toBe(false);
});
it("requires both fresh data and a matching monitoring acknowledgement", () => {
  expect(ruleStatus(mockAlertRule, undefined, connected, now, copper)).toBe(
    "waiting",
  );
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      { ...connected, freshness: "waiting" },
      now,
      copper,
    ),
  ).toBe("waiting");
  expect(ruleStatus(mockAlertRule, active, connected, now, copper)).toBe(
    "monitoring",
  );
  expect(
    ruleStatus(
      mockAlertRule,
      { ...active, activationId: "old" },
      connected,
      now,
      copper,
    ),
  ).toBe("waiting");
});
it("distinguishes interruption, recovery, closed sessions, pause, expiry and unknown contracts", () => {
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      { ...connected, interrupted: true },
      now,
      copper,
    ),
  ).toBe("interrupted");
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      { ...connected, connected: false },
      now,
      copper,
    ),
  ).toBe("interrupted");
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      { ...connected, session: "closed" },
      now,
      copper,
    ),
  ).toBe("closed");
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      { ...connected, session: "no-updates" },
      now,
      copper,
    ),
  ).toBe("monitoring");
  expect(
    ruleStatus(
      { ...mockAlertRule, enabled: false },
      active,
      connected,
      now,
      copper,
    ),
  ).toBe("paused");
  expect(
    ruleStatus(
      mockAlertRule,
      active,
      connected,
      Date.parse(mockAlertRule.expiresAt),
      copper,
    ),
  ).toBe("expired");
  expect(ruleStatus(mockAlertRule, active, connected, now)).toBe("unavailable");
});
it("preserves trigger snapshots and rejects stale, invalid or expired events", () => {
  const notification = triggerNotification(mockAlertRule, mockTrigger);
  expect(notification?.trigger?.threshold).toBe(78500);
  expect(
    triggerNotification({ ...mockAlertRule, activationId: "new" }, mockTrigger),
  ).toBeNull();
  expect(
    triggerNotification({ ...mockAlertRule, enabled: false }, mockTrigger),
  ).toBeNull();
  expect(
    triggerNotification(mockAlertRule, { ...mockTrigger, price: 78490 }),
  ).toBeNull();
  expect(
    triggerNotification(mockAlertRule, {
      ...mockTrigger,
      occurredAt: "2100-01-01T00:00:00Z",
    }),
  ).toBeNull();
  expect(
    triggerNotification(
      { ...mockAlertRule, operator: "lte" },
      { ...mockTrigger, price: 78500 },
    ),
  ).not.toBeNull();
  const edited = { ...mockAlertRule, threshold: 79000 };
  expect(edited.threshold).not.toBe(notification?.trigger?.threshold);
});
it("parses an allowlist, accepts expired stored rules and rejects duplicate identities", () => {
  expect(
    parseAlertConfig({
      rules: [
        {
          ...mockAlertRule,
          token: "secret",
          expiresAt: "2020-01-01T00:00:00Z",
        },
      ],
      notifications: ["private"],
    }),
  ).toEqual({
    rules: [{ ...mockAlertRule, expiresAt: "2020-01-01T00:00:00Z" }],
  });
  expect(() =>
    parseAlertConfig({ rules: [mockAlertRule, mockAlertRule] }),
  ).toThrow("重复");
  expect(() =>
    parseAlertConfig({ rules: [{ ...mockAlertRule, threshold: "78500" }] }),
  ).toThrow();
});
