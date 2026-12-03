import { afterEach, expect, it, vi } from "vitest";
import { localAlerts, parseAlertSnapshot } from "./localAlerts";

const wire = {
  type: "snapshot",
  sequence: 1,
  rules: [{ rule_id: "r1", activation_id: "a1", status: "triggered" }],
  events: [
    {
      event_id: "event1",
      sequence: 1,
      read: true,
      price: 81010,
      occurred_at: "2026-12-02T02:00:00+08:00",
      created_at: "2026-12-02T02:00:01+08:00",
      rule: {
        id: "r1",
        activation_id: "a1",
        name: "铜价",
        symbol: "SHFE.cu2701",
        operator: "gte",
        threshold: 81000,
        expires_at: "2026-12-03T00:00:00+08:00",
        enabled: true,
      },
    },
  ],
  error: null,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("preserves server read state and rejects an invalid trigger", () => {
  const snapshot = parseAlertSnapshot(wire);
  expect(snapshot.notifications[0]).toMatchObject({
    eventId: "event1",
    read: true,
    trigger: { price: 81010 },
  });
  expect(snapshot.rules.r1.authoritative).toBe(true);
  expect(() =>
    parseAlertSnapshot({
      ...wire,
      events: [{ ...wire.events[0], price: 80000 }],
    }),
  ).toThrow("条件");
  expect(() =>
    parseAlertSnapshot({
      ...wire,
      rules: [{ ...wire.rules[0], status: "trading" }],
    }),
  ).toThrow("状态");
});

it("reconnects with a new sequence, drops old socket events and stops on unmount", () => {
  vi.useFakeTimers();
  class Socket {
    static instances: Socket[] = [];
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: ((event: { code: number }) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() {
      Socket.instances.push(this);
    }
    close(code = 1000) {
      this.onclose?.({ code });
    }
    emit(message: unknown) {
      this.onmessage?.({ data: JSON.stringify(message) });
    }
  }
  vi.stubGlobal("WebSocket", Socket);
  const receive = vi.fn();
  const stop = localAlerts.subscribe(receive);
  const first = Socket.instances[0];
  first.onopen?.();
  first.emit(wire);
  first.emit({ type: "heartbeat", sequence: 3 });
  expect(receive.mock.lastCall?.[0].kind).toBe("connection");
  vi.advanceTimersByTime(1000);
  const second = Socket.instances[1];
  second.onopen?.();
  second.emit(wire);
  expect(receive.mock.lastCall?.[0].kind).toBe("snapshot");
  const count = receive.mock.calls.length;
  first.emit(wire);
  expect(receive).toHaveBeenCalledTimes(count);
  stop();
  vi.advanceTimersByTime(30000);
  expect(Socket.instances).toHaveLength(2);
});
