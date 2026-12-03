import { isRecord } from "../../../shared/lib/configValidation";
import type { FailureCode, ReadState } from "../../../shared/lib/readResource";
import type { Candle } from "../../market/api/types";
import { barPeriod, parseBars } from "./bars";

export interface BarStream {
  getSnapshot(): ReadState<Candle[]>;
  subscribe(listener: () => void): () => void;
  retry(): Promise<void>;
}
export type BarStreamFactory = (symbol: string, period: string) => BarStream;

export function createBarStreams(): BarStreamFactory {
  const stores = new Map<string, BarStream>();
  return (symbol, period) => {
    const key = `${symbol}:${period}`;
    const existing = stores.get(key);
    if (existing) return existing;
    let state: ReadState<Candle[]> = {
      packet: null,
      pending: true,
      error: null,
      failedAt: null,
    };
    const listeners = new Set<() => void>();
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 1000;
    let stoppedByServer = false;
    const publish = () => listeners.forEach((listener) => listener());
    const fail = (code: FailureCode) => {
      state = {
        ...state,
        pending: false,
        error: code,
        failedAt: new Date().toISOString(),
        packet: state.packet ? { ...state.packet, freshness: "stale" } : null,
      };
      publish();
    };
    const connect = () => {
      if (!listeners.size) return;
      const url = new URL("/api/v1/market/stream", window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const current = new WebSocket(url);
      socket = current;
      let sequence = 0;
      stoppedByServer = false;
      current.onopen = () => {
        if (socket !== current) return;
        current.send(
          JSON.stringify({
            type: "subscribe_bars",
            request_id: 1,
            symbol,
            period: barPeriod(period),
            limit: 300,
          }),
        );
      };
      current.onmessage = (event: MessageEvent<string>) => {
        if (socket !== current) return;
        try {
          const message: unknown = JSON.parse(event.data);
          if (!isRecord(message) || message.sequence !== sequence + 1)
            throw new Error("图表事件序号无效。");
          sequence++;
          if (message.type === "error") {
            stoppedByServer = [
              "SERIES_LIMIT",
              "INSTRUMENT_NOT_FOUND",
              "CALENDAR_DATE_UNAVAILABLE",
              "BARS_UNAVAILABLE",
              "UPSTREAM_TIMEOUT",
            ].includes(String(message.code));
            fail(
              message.code === "UPSTREAM_TIMEOUT" ? "TIMEOUT" : "UNAVAILABLE",
            );
            current.close();
            return;
          }
          if (message.request_id !== 1) return;
          if (message.type === "ack" || message.type === "heartbeat") return;
          if (message.type !== "bars_snapshot")
            throw new Error("图表事件类型无效。");
          const packet = parseBars(message, symbol, period);
          state = {
            packet:
              packet ||
              (state.packet ? { ...state.packet, freshness: "stale" } : null),
            pending: packet === null,
            error: null,
            failedAt: null,
          };
          retryDelay = 1000;
          publish();
        } catch {
          fail("UNAVAILABLE");
          current.close(1002);
        }
      };
      current.onclose = (event) => {
        if (socket !== current) return;
        socket = null;
        if (event.code === 1008) {
          stoppedByServer = true;
          fail("AUTH_REQUIRED");
        }
        if (!state.error) fail("DISCONNECTED");
        if (listeners.size && !stoppedByServer) {
          timer = setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 10000);
        }
      };
    };
    const stop = () => {
      clearTimeout(timer);
      const current = socket;
      socket = null;
      current?.close();
    };
    const store: BarStream = {
      getSnapshot: () => state,
      subscribe(listener) {
        listeners.add(listener);
        if (listeners.size === 1) {
          stores.set(key, store);
          connect();
        }
        return () => {
          listeners.delete(listener);
          if (!listeners.size) {
            stop();
            if (stores.get(key) === store) stores.delete(key);
          }
        };
      },
      async retry() {
        stop();
        state = { ...state, pending: true, error: null };
        publish();
        connect();
      },
    };
    stores.set(key, store);
    return store;
  };
}
