import { afterEach, expect, it, vi } from "vitest";
import { parseTerm } from "./localTerm";
import { localFuturesData } from "./localFutures";
import { alignTermStructure } from "../model/futuresResearch";

const query = {
  kind: "term",
  product: "SHFE.cu",
  basis: "settlement",
  at: "2026-11-30",
} as const;
const response = {
  source: "TqSdk",
  universe: "current-catalog",
  product: query.product,
  basis: "settlement",
  day: query.at,
  catalog_version: "v1",
  received_at: "2026-12-02T03:00:00+08:00",
  quote_unit: {
    label: "元/吨",
    source_url: "https://www.shfe.com.cn/",
    published_on: "2023-03-29",
    reviewed_on: "2026-12-02",
  },
  rows: [
    {
      symbol: "SHFE.cu2701",
      expiry: "2027-01-15",
      price: 81000,
      day: query.at,
    },
    { symbol: "SHFE.cu2702", expiry: "2027-02-15", price: null, day: null },
    { symbol: "SHFE.cu2703", expiry: null, price: 81200, day: query.at },
  ],
};

afterEach(() => vi.unstubAllGlobals());

it("retains exact-day settlement values and missing months without claiming a historic universe", () => {
  const packet = parseTerm(response, query);
  expect(packet.updatedAt).toBeNull();
  expect(packet.data.retrievedAt).toBe(response.received_at);
  expect(packet.partial).toBe(true);
  expect(packet.data.source).toContain("当前挂牌合约");
  if (packet.data.kind !== "term") throw new Error("wrong dataset");
  const rows = alignTermStructure(packet.data.rows, query.at, packet.data.unit);
  expect(rows.find((row) => row.code === "cu2701")?.value).toBe(81000);
  expect(rows.find((row) => row.code === "cu2702")?.value).toBeNull();
  expect(rows.find((row) => row.code === "cu2703")?.reason).toBe("到期日缺失");
});

it("rejects mixed dates, duplicated months and missing unit evidence", () => {
  for (const patch of [
    { day: "2026-12-01" },
    { quote_unit: null },
    { universe: "historical" },
    { rows: [response.rows[0], response.rows[0]] },
    { rows: [{ ...response.rows[0], day: "2026-12-01" }] },
    { rows: [{ ...response.rows[0], day: null }] },
  ])
    expect(() => parseTerm({ ...response, ...patch }, query)).toThrow();
});

it("requests settlement dates and reports unsupported latest snapshots without fallback", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(response)));
  vi.stubGlobal("fetch", fetch);
  await localFuturesData.query(query, new AbortController().signal);
  expect(fetch.mock.calls[0][0]).toBe("/api/v1/research/term-structure");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    product: query.product,
    basis: "settlement",
    day: query.at,
  });
  await expect(
    localFuturesData.query(
      { ...query, basis: "last" },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "NOT_SUPPORTED" });
  expect(fetch).toHaveBeenCalledTimes(1);
});
