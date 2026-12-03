import { afterEach, describe, expect, it, vi } from "vitest";
import { createLiveMarketSource } from "./liveMarket";
import { marketSnapshot } from "./snapshot";
import {
  parseInstrument,
  parseQuote,
  type InstrumentWire,
  type QuoteWire,
} from "./wire";

const instrument: InstrumentWire = {
  symbol: "SHFE.cu2701",
  name: "沪铜",
  exchange_id: "SHFE",
  product_id: "cu",
  instrument_class: "FUTURE",
  price_tick: 10,
  price_decimals: 0,
  volume_multiple: 5,
  underlying_symbol: null,
  expires_at: null,
  trading_sessions: [],
  quote_unit: null,
};
const quote: QuoteWire = {
  symbol: instrument.symbol,
  updated_at: "2026-12-01T21:01:00+08:00",
  last_price: 81000,
  pre_settlement: 80000,
  change: 1.25,
  change_amount: 1000,
  open: null,
  high: null,
  low: null,
  upper_limit: null,
  lower_limit: null,
  volume: null,
  open_interest: null,
  position_change: null,
  asks: [],
  bids: [],
};
class FakeSocket {
  static OPEN = 1;
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() {
    FakeSocket.instances.push(this);
  }
  send(value: string) {
    this.sent.push(value);
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  receive(value: object) {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeSocket.instances = [];
});
const catalogFetch = () =>
  vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        items: [instrument],
        total: 1,
        catalog_version: "catalog-v1",
      }),
    ),
  );

describe("live market boundary", () => {
  it("uses reviewed quote units without assigning a unit to unknown products", () => {
    const item = parseInstrument({
      ...instrument,
      quote_unit: {
        label: "元/吨",
        source_url:
          "https://www.shfe.com.cn/products/futures/metal/nonferrousmetal/cu_f/",
        published_on: "2023-03-29",
        reviewed_on: "2026-12-02",
      },
    });
    expect(
      marketSnapshot([item], new Map(), () => () => {}).contracts[0].unit,
    ).toBe("元/吨");
    expect(
      marketSnapshot([instrument], new Map(), () => () => {}).contracts[0].unit,
    ).toBe("");
    expect(() =>
      parseInstrument({ ...item, quote_unit: { label: "元/吨" } }),
    ).toThrow();
    expect(
      parseInstrument({
        ...item,
        quote_unit: {
          ...item.quote_unit,
          published_on: null,
          source_url: "http://www.cffex.com.cn/cn/hs300.html",
        },
      }).quote_unit?.published_on,
    ).toBeNull();
  });
  it("shows SDK trading-hour offsets without claiming the current trading day", () => {
    const item = parseInstrument({
      ...instrument,
      trading_sessions: [
        { kind: "day", start: "09:00:00", end: "11:30:00" },
        { kind: "night", start: "21:00:00", end: "25:00:00" },
      ],
    });
    const data = marketSnapshot([item], new Map(), () => () => {});
    expect(data.getTradingSessions(data.contracts[0])).toEqual([
      { label: "日盘 1", time: "09:00 至 11:30" },
      { label: "夜盘 1", time: "21:00 至 次日 01:00" },
    ]);
    expect(() =>
      parseInstrument({
        ...item,
        trading_sessions: [
          { kind: "night", start: "21:00:00", end: "01:00:00" },
        ],
      }),
    ).toThrow();
  });
  it("keeps missing prices missing and derives main-contract identity", () => {
    const source = marketSnapshot(
      [
        instrument,
        {
          ...instrument,
          symbol: "KQ.m@SHFE.cu",
          instrument_class: "CONT",
          underlying_symbol: instrument.symbol,
        },
      ],
      new Map(),
      () => () => {},
    );
    expect(source.contracts[0].isMain).toBe(true);
    expect(source.contracts[0].price).toBeNaN();
    expect(source.getOrderBook(source.contracts[0])).toEqual({
      asks: [],
      bids: [],
    });
    expect(source.getCandles(source.contracts[0], "日K")).toEqual([]);
    expect(() => parseQuote({ ...quote, last_price: Infinity })).toThrow();
  });

  it("shares observers, ignores expired replies and releases subscriptions", async () => {
    vi.stubGlobal("fetch", catalogFetch());
    vi.stubGlobal("WebSocket", FakeSocket);
    const source = createLiveMarketSource();
    await source.start();
    const data = source.getSnapshot().packet!.data;
    const release = data.observeQuotes!("table", [
      instrument.symbol,
      "OLD.symbol",
    ]);
    const other = data.observeQuotes!("chart", [instrument.symbol]);
    const ws = FakeSocket.instances[0];
    ws.open();
    await Promise.resolve();
    expect(JSON.parse(ws.sent[0]).symbols).toEqual([instrument.symbol]);
    ws.receive({
      type: "snapshot",
      sequence: 1,
      request_id: 1,
      items: [quote],
      pending: [],
      errors: {},
    });
    expect(source.getSnapshot().packet!.data.contracts[0].price).toBe(81000);
    release();
    await Promise.resolve();
    expect(ws.sent).toHaveLength(1);
    other();
    await Promise.resolve();
    expect(JSON.parse(ws.sent[1]).symbols).toEqual([]);
    ws.receive({
      type: "delta",
      sequence: 2,
      request_id: 1,
      items: [{ ...quote, last_price: 1 }],
      pending: [],
      errors: {},
    });
    expect(source.getSnapshot().packet!.data.contracts[0].price).toBe(81000);
    source.stop();
  });

  it("retains stale values on sequence gaps and requests a fresh reconnect snapshot", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", catalogFetch());
    vi.stubGlobal("WebSocket", FakeSocket);
    const source = createLiveMarketSource();
    await source.start();
    source.getSnapshot().packet!.data.observeQuotes!("table", [
      instrument.symbol,
    ]);
    const first = FakeSocket.instances[0];
    first.open();
    first.receive({
      type: "snapshot",
      sequence: 1,
      request_id: 1,
      items: [quote],
      pending: [],
      errors: {},
    });
    first.receive({
      type: "delta",
      sequence: 3,
      request_id: 1,
      items: [],
      pending: [],
      errors: {},
    });
    expect(source.getSnapshot().packet!.freshness).toBe("stale");
    expect(source.getSnapshot().packet!.data.contracts[0].price).toBe(81000);
    await vi.advanceTimersByTimeAsync(1000);
    const second = FakeSocket.instances[1];
    second.open();
    expect(JSON.parse(second.sent[0])).toMatchObject({
      request_id: 1,
      symbols: [instrument.symbol],
    });
    second.receive({
      type: "snapshot",
      sequence: 1,
      request_id: 1,
      items: [{ ...quote, last_price: 81010 }],
      pending: [],
      errors: {},
    });
    expect(source.getSnapshot().error).toBeNull();
    expect(source.getSnapshot().packet!.data.contracts[0].price).toBe(81010);
    source.stop();
  });
});
