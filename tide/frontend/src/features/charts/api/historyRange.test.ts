import { afterEach, expect, it, vi } from "vitest";
import { localHistoryRange } from "./historyRange";

afterEach(() => vi.unstubAllGlobals());
const symbol = "SHFE.cu2701";
const start = "2026-11-01T00:00:00+08:00",
  end = "2026-11-03T00:00:00+08:00";
const query = { start: Date.parse(start), end: Date.parse(end) };
const response = {
  symbol,
  period: "1d",
  status: "ready",
  source: "TqSdk",
  requested_start: start,
  requested_end: end,
  items: [
    {
      time: start,
      time_ns: "1793462400000000000",
      open: 1,
      high: 3,
      low: 1,
      close: 2,
      volume: null,
      open_interest: 8,
      closed: null,
    },
  ],
  source_time: start,
  has_more: false,
  history_limit_reached: false,
  partial: true,
};

it("posts explicit bounded dates and preserves original missing values", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(response)));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  const result = await localHistoryRange(symbol, "日K", query, signal);
  expect(fetcher.mock.calls[0][0]).toBe("/api/v1/history/range");
  expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST", signal });
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    symbol,
    period: "1d",
    start: new Date(query.start).toISOString(),
    end: new Date(query.end).toISOString(),
  });
  expect(result.packet.data[0].volume).toBeNaN();
  expect(result.packet.partial).toBe(true);
  expect(result.start).toBe(query.start);
});

it("rejects mismatched ranges, exclusive-end records, and incomplete replies", async () => {
  for (const patch of [
    { requested_end: start },
    { items: [{ ...response.items[0], time: end }] },
    { has_more: true },
  ]) {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ...response, ...patch })),
        ),
    );
    await expect(
      localHistoryRange(symbol, "日K", query, new AbortController().signal),
    ).rejects.toThrow();
  }
});

it("distinguishes permission and busy errors without echoing untrusted error text", async () => {
  for (const [code, message] of [
    ["HISTORY_PERMISSION_REQUIRED", "专业版"],
    ["HISTORY_BUSY", "正在执行"],
  ]) {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({
              error: { code, message: "secret-upstream-text" },
            }),
            { status: 403 },
          ),
        ),
    );
    await expect(
      localHistoryRange(symbol, "日K", query, new AbortController().signal),
    ).rejects.toThrow(message);
  }
});
