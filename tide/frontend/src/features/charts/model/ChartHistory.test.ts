import { expect, it, vi } from "vitest";
import { createHistoryStore } from "./ChartHistory";
import type { Candle } from "../../market/api/types";
const candle = (time: number): Candle => ({
  time,
  label: String(time),
  open: 10,
  close: 12,
  high: 14,
  low: 8,
  volume: 100,
  openInterest: 200,
});

it("keeps loaded history when the current candle updates or a new bar opens", async () => {
  const store = createHistoryStore([candle(200), candle(300)], async () => ({
    candles: [candle(100)],
    hasMore: false,
    historyLimitReached: true,
  }));
  await store.loadEarlier();
  store.replaceLatest([{ ...candle(300), close: 15 }, candle(400)]);
  expect(store.getSnapshot().candles.map((bar) => bar.time)).toEqual([
    100, 200, 300, 400,
  ]);
  expect(store.getSnapshot().candles[2].close).toBe(15);
  expect(store.getSnapshot().historyLimitReached).toBe(true);
});

it("prepends unique earlier samples, preserves current data and ends when exhausted", async () => {
  const load = vi.fn(async () => ({
    candles: [
      candle(200),
      candle(100),
      candle(100),
      { ...candle(300), close: 99 },
    ],
    hasMore: false,
  }));
  const store = createHistoryStore([candle(300), candle(400)], load);
  await store.loadEarlier();
  expect(store.getSnapshot().candles).toEqual([100, 200, 300, 400].map(candle));
  expect(store.getSnapshot().hasMore).toBe(false);
  await store.loadEarlier();
  expect(load).toHaveBeenCalledOnce();
});

it("retains existing data on failure and permits a successful retry", async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error("failed"))
    .mockResolvedValueOnce({ candles: [candle(100)], hasMore: false });
  const store = createHistoryStore([candle(200)], load);
  await store.loadEarlier();
  expect(store.getSnapshot()).toMatchObject({
    pending: false,
    candles: [candle(200)],
  });
  expect(store.getSnapshot().error).not.toBeNull();
  await store.loadEarlier();
  expect(store.getSnapshot()).toMatchObject({
    error: null,
    candles: [candle(100), candle(200)],
  });
});

it("locks duplicate requests and ignores late history after abort", async () => {
  let resolve: (value: {
    candles: Candle[];
    hasMore: boolean;
  }) => void = () => {};
  const load = vi.fn(
    () =>
      new Promise<{ candles: Candle[]; hasMore: boolean }>((done) => {
        resolve = done;
      }),
  );
  const store = createHistoryStore([candle(300)], load);
  const pending = store.loadEarlier();
  expect(store.getSnapshot().pending).toBe(true);
  await store.loadEarlier();
  expect(load).toHaveBeenCalledOnce();
  store.abort();
  resolve({ candles: [candle(100)], hasMore: false });
  await pending;
  expect(store.getSnapshot().candles).toEqual([candle(300)]);
});
