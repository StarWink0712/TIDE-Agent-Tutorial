import { afterEach, expect, it, vi } from "vitest";
import { parseLiveTerm } from "./localLiveTerm";
import { localFuturesData } from "./localFutures";
import { alignTermStructure } from "../model/futuresResearch";

const query = {
  kind: "term",
  product: "SHFE.cu",
  basis: "last",
  at: "latest",
} as const;
const captured = "2026-12-02T09:30:00+08:00";
const response = {
  source: "TqSdk",
  universe: "current-catalog",
  observation: "local-latest-quotes",
  product: query.product,
  basis: "last",
  captured_at: captured,
  max_quote_age_seconds: 30,
  future_tolerance_seconds: 5,
  catalog_version: "v1",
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
      quote_at: "2026-12-02T09:29:59+08:00",
      state: "ready",
      error_code: null,
    },
    {
      symbol: "SHFE.cu2702",
      expiry: "2027-02-15",
      price: 81200,
      quote_at: "2026-12-02T09:29:58+08:00",
      state: "ready",
      error_code: null,
    },
    {
      symbol: "SHFE.cu2703",
      expiry: "2027-03-15",
      price: 81500,
      quote_at: "2026-12-02T09:00:00+08:00",
      state: "stale",
      error_code: null,
    },
  ],
};
afterEach(() => vi.unstubAllGlobals());

it("separates one observation time from distinct quote times and keeps stale prices out of the curve", () => {
  const result = parseLiveTerm(response, query);
  if (result.data.kind !== "term") throw new Error("wrong dataset");
  expect(result.updatedAt).toBeNull();
  expect(result.data.retrievedAt).toBe(captured);
  expect(result.data.coverage).toEqual({
    start: "2027-01-15",
    end: "2027-03-15",
  });
  expect(result.data.rows.map((row) => row.at)).toEqual(
    response.rows.map((row) => row.quote_at),
  );
  const rows = alignTermStructure(
    result.data.rows,
    "latest",
    result.data.unit,
    result.data.observedAt,
  );
  expect(rows.map((row) => row.value)).toEqual([81000, 81200, null]);
  expect(rows[2].price).toBe(81500);
  expect(rows[2].reason).toBe("报价已过期");
  expect(
    alignTermStructure(
      result.data.rows,
      "latest",
      result.data.unit,
      "different",
    )[0].value,
  ).toBeNull();
});

it("rejects falsely fresh values, different products, changed freshness limits and unknown states", () => {
  for (const patch of [
    { max_quote_age_seconds: 300 },
    { rows: [{ ...response.rows[2], state: "ready" }] },
    { rows: [{ ...response.rows[0], quote_at: "2026-12-02T09:30:06+08:00" }] },
    { rows: [{ ...response.rows[0], quote_at: null }] },
    { rows: [{ ...response.rows[0], symbol: "SHFE.au2702" }] },
    { rows: [{ ...response.rows[0], state: "connected" }] },
  ])
    expect(() => parseLiveTerm({ ...response, ...patch }, query)).toThrow();
});

it("requests a current observation without turning a historical time into a latest request", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(response)));
  vi.stubGlobal("fetch", fetch);
  await localFuturesData.query(query, new AbortController().signal);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    product: query.product,
    basis: "last",
  });
  await expect(
    localFuturesData.query(
      { ...query, at: captured },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: "NOT_SUPPORTED" });
  expect(fetch).toHaveBeenCalledOnce();
});
