import { afterEach, expect, it, vi } from "vitest";
import { parseTicks } from "./ticks";
import { createTickStreams } from "./tickStreams";

const symbol = "SHFE.cu2701";
const row = {
  id: "100",
  time: "2026-12-02T09:00:00+08:00",
  time_ns: "1796173200000000000",
  price: null,
  cumulative_volume: 100,
  open_interest: 50,
  volume_delta: null,
  position_change: null,
};
const packet = {
  symbol,
  status: "ready",
  source_time: row.time,
  received_at: row.time,
  partial: true,
  items: [
    row,
    {
      ...row,
      id: "101",
      price: 81010,
      cumulative_volume: 102,
      volume_delta: 2,
      position_change: -1,
    },
  ],
};

class Socket {
  static instances: Socket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  sent: string[] = [];
  constructor() {
    Socket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close(code = 1000) {
    this.onclose?.({ code });
  }
  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Socket.instances = [];
});

it("keeps equal-time ticks separate, orders newest first and preserves missing values", () => {
  const result = parseTicks(packet, symbol)!;
  expect(result.data.map((tick) => tick.id)).toEqual(["101", "100"]);
  expect(result.data[0].volumeDelta).toBe(2);
  expect(result.data[0].positionChange).toBe(-1);
  expect(result.data[1].price).toBeNaN();
  expect(result.data[1].volumeDelta).toBeNaN();
  expect(() => parseTicks({ ...packet, items: [row, row] }, symbol)).toThrow(
    "顺序",
  );
  expect(() => parseTicks(packet, "other")).toThrow();
});

it("shares a stream, resubscribes after sequence loss and releases the last listener", () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const factory = createTickStreams();
  const stream = factory(symbol);
  const release = stream.subscribe(vi.fn());
  const secondRelease = factory(symbol).subscribe(vi.fn());
  expect(Socket.instances).toHaveLength(1);
  const first = Socket.instances[0];
  first.onopen?.();
  expect(JSON.parse(first.sent[0])).toMatchObject({
    type: "subscribe_ticks",
    symbol,
    limit: 200,
  });
  first.receive({
    ...packet,
    type: "ticks_snapshot",
    sequence: 1,
    request_id: 1,
  });
  first.receive({ type: "heartbeat", sequence: 3, request_id: 1 });
  expect(stream.getSnapshot().packet?.freshness).toBe("stale");
  expect(stream.getSnapshot().packet?.data).toHaveLength(2);
  vi.advanceTimersByTime(1000);
  const second = Socket.instances[1];
  second.onopen?.();
  second.receive({
    ...packet,
    type: "ticks_snapshot",
    sequence: 1,
    request_id: 1,
  });
  expect(stream.getSnapshot().error).toBeNull();
  first.receive({ type: "heartbeat", sequence: 9 });
  expect(stream.getSnapshot().error).toBeNull();
  release();
  secondRelease();
  vi.advanceTimersByTime(30000);
  expect(Socket.instances).toHaveLength(2);
});
