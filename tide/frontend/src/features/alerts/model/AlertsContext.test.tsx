import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import { AlertsProvider, useAlerts } from "./AlertsContext";
import type { AlertAvailability } from "./types";
import { LocalConfigProvider } from "../../../shared/lib/LocalConfig";
import {
  parseWorkspaceConfig,
  workspaceDefaults,
} from "../../../app/workspaceConfig";
import {
  createAlertTestSource,
  mockAlertRule,
  mockTrigger,
} from "../../../mocks/alerts";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { triggerNotification } from "./rules";

afterEach(() => vi.useRealTimers());
function setup(rule = mockAlertRule, source = createAlertTestSource()) {
  let availability: AlertAvailability = {
    connected: true,
    interrupted: false,
    freshness: "fresh",
  };
  const defaults = { ...workspaceDefaults([]), alerts: { rules: [rule] } };
  const hook = renderHook(useAlerts, {
    wrapper: ({ children }: PropsWithChildren) => (
      <LocalConfigProvider defaults={defaults} parse={parseWorkspaceConfig}>
        <AlertsProvider
          contracts={mockMarketData.contracts}
          availability={availability}
          source={source}
        >
          {children}
        </AlertsProvider>
      </LocalConfigProvider>
    ),
  });
  return {
    ...hook,
    source,
    changeAvailability(next: AlertAvailability) {
      availability = next;
      hook.rerender();
    },
  };
}
it("only shows monitoring after acknowledgement and distinguishes disconnect/recovery from closure", async () => {
  const { result, source, changeAvailability } = setup();
  expect(result.current.status(result.current.rules[0])).toBe("waiting");
  act(() =>
    source.emit({
      kind: "monitor",
      ruleId: mockAlertRule.id,
      activationId: mockAlertRule.activationId,
      status: "monitoring",
    }),
  );
  expect(result.current.status(result.current.rules[0])).toBe("monitoring");
  changeAvailability({ connected: false, interrupted: true });
  expect(result.current.status(result.current.rules[0])).toBe("interrupted");
  changeAvailability({
    connected: true,
    interrupted: false,
    freshness: "fresh",
    session: "closed",
  });
  expect(result.current.status(result.current.rules[0])).toBe("closed");
  changeAvailability({
    connected: true,
    interrupted: false,
    freshness: "fresh",
    session: "open",
  });
  expect(result.current.status(result.current.rules[0])).toBe("monitoring");
  await act(async () => {
    await result.current.setEnabled(result.current.rules[0], false);
  });
  act(() => source.emit(mockTrigger));
  expect(result.current.notifications).toEqual([]);
  expect(result.current.status(result.current.rules[0])).toBe("paused");
});
it("rearms a consumed rule with a new activation and unsubscribes on unmount", async () => {
  const { result, source, unmount } = setup();
  act(() => source.emit(mockTrigger));
  const oldSnapshot = structuredClone(result.current.notifications[0]);
  await act(async () => {
    await result.current.setEnabled(result.current.rules[0], true);
  });
  const activationId = result.current.rules[0].activationId;
  act(() =>
    source.emit({
      ...mockTrigger,
      eventId: "new-activation-event",
      activationId,
    }),
  );
  expect(result.current.notifications).toHaveLength(2);
  expect(result.current.notifications[1]).toEqual(oldSnapshot);
  expect(result.current.rules[0].enabled).toBe(false);
  unmount();
  act(() => source.emit({ ...mockTrigger, eventId: "after-unmount" }));
  expect(result.current.notifications).toHaveLength(2);
});
it("updates expired labels without monitoring prices and allows expired rules to be paused", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T10:00:00+08:00"));
  const { result } = setup({
    ...mockAlertRule,
    expiresAt: "2026-12-01T10:01:00+08:00",
  });
  act(() => vi.advanceTimersByTime(60000));
  expect(result.current.status(result.current.rules[0])).toBe("expired");
  expect(result.current.notifications).toEqual([]);
  await act(async () => {
    expect(
      await result.current.setEnabled(result.current.rules[0], false),
    ).toBe("");
  });
  expect(result.current.rules[0].enabled).toBe(false);
});

it("restores server events without mutating config and waits for read acknowledgement", async () => {
  let complete: () => void = () => {};
  const source = {
    ...createAlertTestSource(),
    authoritative: true,
    markRead: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    ),
  };
  const { result } = setup(mockAlertRule, source);
  const notification = triggerNotification(mockAlertRule, mockTrigger)!;
  const snapshot = {
    kind: "snapshot" as const,
    rules: {
      [mockAlertRule.id]: {
        activationId: mockAlertRule.activationId,
        status: "triggered" as const,
        authoritative: true,
      },
    },
    notifications: [notification],
    error: null,
  };
  act(() => {
    source.emit(snapshot);
    source.emit(snapshot);
  });
  expect(result.current.notifications).toHaveLength(1);
  expect(result.current.rules[0].enabled).toBe(true);
  expect(result.current.status(result.current.rules[0])).toBe("triggered");
  let pending: Promise<void>;
  act(() => {
    pending = result.current.markRead(notification.eventId);
  });
  expect(result.current.notifications[0].read).toBe(false);
  await act(async () => {
    complete();
    await pending;
  });
  expect(source.markRead).toHaveBeenCalledWith([notification.eventId]);
  expect(result.current.notifications[0].read).toBe(true);
  act(() => source.emit(snapshot));
  expect(result.current.notifications[0].read).toBe(true);
});

it("uses server monitoring freshness and changes to interrupted on transport failure", () => {
  const source = { ...createAlertTestSource(), authoritative: true };
  const { result, changeAvailability } = setup(mockAlertRule, source);
  changeAvailability({
    connected: true,
    interrupted: false,
    freshness: "waiting",
  });
  act(() =>
    source.emit({
      kind: "snapshot",
      rules: {
        [mockAlertRule.id]: {
          activationId: mockAlertRule.activationId,
          status: "monitoring",
          authoritative: true,
        },
      },
      notifications: [],
      error: null,
    }),
  );
  expect(result.current.status(result.current.rules[0])).toBe("monitoring");
  act(() => source.emit({ kind: "connection", error: "连接已中断。" }));
  expect(result.current.status(result.current.rules[0])).toBe("interrupted");
});
