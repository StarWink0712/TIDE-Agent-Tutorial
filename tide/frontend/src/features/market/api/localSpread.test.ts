import { afterEach, expect, it, vi } from "vitest";
import { parseSpread } from "./localSpread";
import { localFuturesData } from "./localFutures";

const times = ["2026-11-27T00:00:00+08:00", "2026-11-30T00:00:00+08:00"];
const query = {
  kind: "spread",
  a: "SHFE.cu2701",
  b: "SHFE.cu2702",
  period: "日K",
  count: 20,
} as const;
const unit = {
  label: "元/吨",
  source_url: "https://www.shfe.com.cn/",
  published_on: "2023-03-29",
  reviewed_on: "2026-12-02",
};
function bars(symbol: string, offset: number) {
  return {
    symbol,
    period: "1d",
    status: "ready",
    source_time: times[1],
    partial: true,
    has_more: false,
    history_limit_reached: false,
    items: times.map((time, index) => ({
      time,
      time_ns: String(Date.parse(time) * 1e6),
      open: 100 + offset,
      high: 110 + offset,
      low: 90 + offset,
      close: 100 + index + offset,
      volume: null,
      open_interest: null,
      closed: null,
    })),
  };
}
const response = {
  method: "aligned-spread-v1",
  source: "TqSdk",
  period: "1d",
  quote_unit: unit,
  a: bars(query.a, 0),
  b: bars(query.b, 2),
  points: times.map((time) => ({ time, value: -2 })),
};

afterEach(() => vi.unstubAllGlobals());

it("preserves the computed spread and original research samples without fabricated missing values", () => {
  const packet = parseSpread(response, query);
  expect(packet.updatedAt).toBeNull();
  expect(packet.partial).toBe(true);
  expect(packet.data.unit).toBe("元/吨");
  if (packet.data.kind !== "spread") throw new Error("wrong dataset");
  expect(packet.data.points).toEqual(
    times.map((time) => ({ time: Date.parse(time), value: -2 })),
  );
  expect(packet.data.a[0].volume).toBeNaN();
  expect(packet.data.b[0].close).toBe(102);
});

it("rejects missing units, swapped legs, and mismatched samples or periods", () => {
  for (const changed of [
    { quote_unit: null },
    { a: response.b, b: response.a },
    { period: "1mo" },
    { points: [...response.points].reverse() },
    { a: { ...response.a, items: response.a.items.slice(1) } },
    {
      points: [
        { ...response.points[0], value: Number.NaN },
        response.points[1],
      ],
    },
  ])
    expect(() => parseSpread({ ...response, ...changed }, query)).toThrow();
});

it("sends the normalized period to the business spread endpoint", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(response)));
  vi.stubGlobal("fetch", fetch);
  await localFuturesData.query(query, new AbortController().signal);
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/analytics/spreads");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    a: query.a,
    b: query.b,
    period: "1d",
    count: 20,
  });
});
