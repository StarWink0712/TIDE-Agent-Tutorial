import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type { FailureCode, ReadState } from "../../../shared/lib/readResource";
import { marketSnapshot } from "./snapshot";
import type { MarketDataSource } from "./types";
import {
  parseCatalogPage,
  parseQuote,
  type InstrumentWire,
  type QuoteWire,
} from "./wire";

export interface LiveMarketSource {
  getSnapshot(): ReadState<MarketDataSource>;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  stop(): void;
  retry(): Promise<void>;
}

export function createLiveMarketSource(): LiveMarketSource {
  let state: ReadState<MarketDataSource> = {
    packet: null,
    pending: false,
    error: null,
    failedAt: null,
  };
  const listeners = new Set<() => void>();
  const observers = new Map<string, string[]>();
  let instruments: InstrumentWire[] = [];
  let quotes = new Map<string, QuoteWire>();
  let socket: WebSocket | null = null;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0,
    active = false,
    reconnectDelay = 1000,
    requestId = 0,
    sequence = 0;
  let signature = "";
  let scheduled = false;
  const publish = () => listeners.forEach((listener) => listener());
  const fail = (error: FailureCode) => {
    state = {
      ...state,
      packet: state.packet ? { ...state.packet, freshness: "stale" } : null,
      pending: false,
      error,
      failedAt: new Date().toISOString(),
    };
    publish();
  };
  function syncSubscription(force = false) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    const known = new Set(instruments.map((item) => item.symbol));
    const wanted = [...new Set([...observers.values()].flat())]
      .filter((symbol) => known.has(symbol))
      .sort();
    const next = wanted.join("\n");
    if (!force && signature === next) return;
    if (wanted.length > 256) {
      fail("UNAVAILABLE");
      return;
    }
    signature = next;
    socket.send(
      JSON.stringify({
        type: "subscribe",
        request_id: ++requestId,
        symbols: wanted,
      }),
    );
  }
  function scheduleSubscription() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      syncSubscription();
    });
  }
  const observeQuotes = (owner: string, symbols: string[]) => {
    observers.set(owner, symbols);
    scheduleSubscription();
    return () => {
      if (observers.get(owner) === symbols) observers.delete(owner);
      scheduleSubscription();
    };
  };
  function update(partial = false) {
    const times = [...quotes.values()]
      .map((quote) => quote.updated_at)
      .filter((time): time is string => time !== null);
    const updatedAt = times.reduce<string | null>(
      (latest, time) =>
        latest === null || Date.parse(time) > Date.parse(latest)
          ? time
          : latest,
      null,
    );
    const data = marketSnapshot(instruments, new Map(quotes), observeQuotes);
    state = {
      packet: {
        data,
        updatedAt,
        freshness: updatedAt ? "fresh" : "waiting",
        session:
          updatedAt && Date.now() - Date.parse(updatedAt) > 60_000
            ? "no-updates"
            : undefined,
        partial,
      },
      pending: false,
      error: null,
      failedAt: null,
    };
    publish();
  }
  function openStream(run: number) {
    if (!active || run !== generation) return;
    const url = new URL("/api/v1/market/stream", window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      if (run !== generation) {
        current.close();
        return;
      }
      requestId = 0;
      sequence = 0;
      signature = "";
      syncSubscription(true);
    };
    current.onmessage = (event: MessageEvent<string>) => {
      if (run !== generation || socket !== current) return;
      try {
        const message: unknown = JSON.parse(event.data);
        if (
          !isRecord(message) ||
          typeof message.sequence !== "number" ||
          message.sequence !== sequence + 1
        )
          throw new Error("行情序列不连续。");
        sequence = message.sequence;
        if (message.type === "error") {
          fail(
            message.code === "UPSTREAM_AUTH_REQUIRED"
              ? "AUTH_REQUIRED"
              : "UNAVAILABLE",
          );
          return;
        }
        if (message.request_id !== requestId) return;
        if (message.type === "ack" || message.type === "heartbeat") return;
        if (
          (message.type !== "snapshot" && message.type !== "delta") ||
          !Array.isArray(message.items) ||
          !Array.isArray(message.pending) ||
          !isRecord(message.errors)
        )
          throw new Error("行情事件格式无效。");
        const received = message.items.map(parseQuote);
        if (message.type === "snapshot") quotes = new Map();
        const known = new Set(instruments.map((item) => item.symbol));
        for (const quote of received) {
          if (!known.has(quote.symbol)) throw new Error("行情包含未知合约。");
          quotes.set(quote.symbol, quote);
        }
        reconnectDelay = 1000;
        update(
          message.pending.length > 0 || Object.keys(message.errors).length > 0,
        );
      } catch {
        fail("UNAVAILABLE");
        current.close(1002);
      }
    };
    current.onclose = () => {
      if (run !== generation || !active || socket !== current) return;
      socket = null;
      fail("DISCONNECTED");
      timer = setTimeout(() => openStream(run), reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 10000);
    };
  }
  function stop() {
    active = false;
    generation++;
    clearTimeout(timer);
    controller?.abort();
    socket?.close();
    socket = null;
    if (state.packet) fail("DISCONNECTED");
    else {
      state = { ...state, pending: false };
      publish();
    }
  }
  async function start() {
    stop();
    active = true;
    const run = generation;
    const request = new AbortController();
    controller = request;
    quotes = new Map();
    state = { packet: null, pending: true, error: null, failedAt: null };
    publish();
    try {
      const found: InstrumentWire[] = [];
      let version: string | null = null;
      let total = 0;
      do {
        const parameters = new URLSearchParams({
          offset: String(found.length),
          limit: "200",
        });
        if (version) parameters.set("catalog_version", version);
        const page = parseCatalogPage(
          await requestJson(`/api/v1/instruments?${parameters}`, {
            signal: request.signal,
          }),
        );
        if (!page.items.length && found.length < page.total)
          throw new Error("合约目录分页无效。");
        if (version !== null && version !== page.catalogVersion)
          throw new Error("合约目录版本已变化。");
        version = page.catalogVersion;
        total = page.total;
        found.push(...page.items);
      } while (found.length < total);
      if (run !== generation) return;
      instruments = found;
      update();
      openStream(run);
    } catch (error) {
      if (!request.signal.aborted && run === generation)
        fail(
          error instanceof ApiError && error.status === 401
            ? "AUTH_REQUIRED"
            : "UNAVAILABLE",
        );
    }
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    stop,
    retry: start,
  };
}
