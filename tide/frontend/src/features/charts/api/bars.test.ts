import { afterEach, expect, it, vi } from "vitest";
import { localBarHistory, parseBars } from "./bars";
import { createBarStreams } from "./barStreams";

const symbol = "SHFE.cu2701";
const item = {
  time: "2026-12-01T00:00:00+08:00",
  time_ns: "1796054400000000000",
  open: 10,
  high: 15,
  low: 9,
  close: 12,
  volume: 100,
  open_interest: 200,
  closed: null,
};
const packet = {
  symbol,
  period: "1d",
  status: "ready",
  items: [item],
  source_time: item.time,
  has_more: false,
  history_limit_reached: true,
  partial: false,
};
class Socket {
  static instances: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor() {
    Socket.instances.push(this);
  }
  send(text: string) {
    this.sent.push(text);
  }
  close(code = 1000) {
    this.closed = true;
    this.onclose?.({ code });
  }
  receive(value: object) {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Socket.instances = [];
});

it("validates scope and order, preserves unfinished bars and never fills a missing price", () => {
  const parsed = parseBars(packet, symbol, "日K")!;
  expect(parsed.data[0]).toMatchObject({
    closed: null,
    close: 12,
    timeNs: item.time_ns,
  });
  expect(parsed.historyLimitReached).toBe(true);
  expect(() => parseBars(packet, "other", "日K")).toThrow();
  expect(() =>
    parseBars({ ...packet, items: [item, item] }, symbol, "日K"),
  ).toThrow();
  expect(
    parseBars({ ...packet, items: [{ ...item, close: null }] }, symbol, "日K"),
  ).toMatchObject({ partial: true, data: [] });
  expect(
    parseBars({ ...packet, items: [{ ...item, volume: null }] }, symbol, "日K")!
      .data[0].volume,
  ).toBeNaN();
});

it("shares a chart stream, keeps stale data while reconnecting and rejects old sockets", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const factory = createBarStreams();
  const source = factory(symbol, "日K");
  expect(factory(symbol, "日K")).toBe(source);
  const release = source.subscribe(() => {});
  const releaseOther = source.subscribe(() => {});
  const first = Socket.instances[0];
  first.onopen?.();
  expect(JSON.parse(first.sent[0])).toMatchObject({
    type: "subscribe_bars",
    period: "1d",
  });
  first.receive({
    ...packet,
    type: "bars_snapshot",
    request_id: 1,
    sequence: 1,
  });
  release();
  expect(first.closed).toBe(false);
  first.close();
  expect(source.getSnapshot().packet!.freshness).toBe("stale");
  await vi.advanceTimersByTimeAsync(1000);
  const next = Socket.instances[1];
  next.onopen?.();
  next.receive({
    ...packet,
    status: "waiting",
    items: [],
    type: "bars_snapshot",
    request_id: 1,
    sequence: 1,
  });
  expect(source.getSnapshot().packet!.data[0].close).toBe(12);
  expect(source.getSnapshot().pending).toBe(true);
  next.receive({
    ...packet,
    items: [{ ...item, close: 13 }],
    type: "bars_snapshot",
    request_id: 1,
    sequence: 2,
  });
  first.receive({
    ...packet,
    type: "bars_snapshot",
    request_id: 1,
    sequence: 2,
  });
  expect(source.getSnapshot().packet!.data[0].close).toBe(13);
  releaseOther();
  expect(next.closed).toBe(true);
});

it("does not repeatedly reconnect a denied subscription", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const source = createBarStreams()(symbol, "月K");
  const release = source.subscribe(() => {});
  Socket.instances[0].onopen?.();
  Socket.instances[0].receive({
    type: "error",
    sequence: 1,
    request_id: 0,
    code: "SERIES_LIMIT",
  });
  await vi.advanceTimersByTimeAsync(20000);
  expect(Socket.instances).toHaveLength(1);
  release();
});

it("requests bounded older data with a cancellable timestamp cursor", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(packet)));
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController();
  const result = await localBarHistory(
    symbol,
    "日K",
    Date.parse(item.time),
    controller.signal,
  );
  expect(result.historyLimitReached).toBe(true);
  const url = new URL(fetcher.mock.calls[0][0], "http://localhost");
  expect(url.searchParams.get("before")).toBe(
    new Date(item.time).toISOString(),
  );
  expect(fetcher.mock.calls[0][1].signal).toBe(controller.signal);
});
