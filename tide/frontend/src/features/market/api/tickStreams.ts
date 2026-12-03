import { isRecord } from "../../../shared/lib/configValidation";
import type { FailureCode, ReadState } from "../../../shared/lib/readResource";
import { parseTicks } from "./ticks";
import type { Tick } from "./types";

export interface TickStream {
  getSnapshot(): ReadState<Tick[]>;
  subscribe(listener: () => void): () => void;
  retry(): Promise<void>;
}
export type TickStreamFactory = (symbol: string) => TickStream;

export function createTickStreams(): TickStreamFactory {
  const stores = new Map<string, TickStream>();
  return (symbol) => {
    const existing = stores.get(symbol);
    if (existing) return existing;
    let state: ReadState<Tick[]> = {
      packet: null,
      pending: true,
      error: null,
      failedAt: null,
    };
    let socket: WebSocket | null = null;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let delay = 1000;
    let blocked = false;
    const listeners = new Set<() => void>();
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
      blocked = false;
      let sequence = 0;
      let lastMessage = Date.now();
      current.onopen = () => {
        if (socket !== current) return;
        current.send(
          JSON.stringify({
            type: "subscribe_ticks",
            request_id: 1,
            symbol,
            limit: 200,
          }),
        );
        heartbeat = setInterval(() => {
          if (Date.now() - lastMessage > 25000) current.close();
        }, 5000);
      };
      current.onmessage = (event: MessageEvent<string>) => {
        if (socket !== current) return;
        try {
          const message: unknown = JSON.parse(event.data);
          if (!isRecord(message) || message.sequence !== sequence + 1)
            throw new Error("Tick 事件序号无效。");
          sequence++;
          lastMessage = Date.now();
          if (message.type === "error") {
            blocked = [
              "TICK_LIMIT",
              "TICKS_UNAVAILABLE",
              "UPSTREAM_TIMEOUT",
              "INSTRUMENT_NOT_FOUND",
              "UNSUPPORTED_INSTRUMENT",
            ].includes(String(message.code));
            fail(
              message.code === "UPSTREAM_TIMEOUT" ? "TIMEOUT" : "UNAVAILABLE",
            );
            current.close();
            return;
          }
          if (
            message.request_id !== 1 ||
            message.type === "ack" ||
            message.type === "heartbeat"
          )
            return;
          if (message.type !== "ticks_snapshot")
            throw new Error("Tick 事件类型无效。");
          const packet = parseTicks(message, symbol);
          state = {
            packet:
              packet ||
              (state.packet ? { ...state.packet, freshness: "stale" } : null),
            pending: packet === null,
            error: null,
            failedAt: null,
          };
          delay = 1000;
          publish();
        } catch {
          fail("UNAVAILABLE");
          current.close(1002);
        }
      };
      current.onerror = () => current.close();
      current.onclose = (event) => {
        if (socket !== current) return;
        clearInterval(heartbeat);
        socket = null;
        if (event.code === 1008) {
          blocked = true;
          fail("AUTH_REQUIRED");
        } else if (!state.error) fail("DISCONNECTED");
        if (listeners.size && !blocked) {
          reconnect = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 10000);
        }
      };
    };
    const stop = () => {
      clearTimeout(reconnect);
      clearInterval(heartbeat);
      const previous = socket;
      socket = null;
      previous?.close();
    };
    const store: TickStream = {
      getSnapshot: () => state,
      subscribe(listener) {
        listeners.add(listener);
        if (listeners.size === 1) {
          stores.set(symbol, store);
          connect();
        }
        return () => {
          listeners.delete(listener);
          if (!listeners.size) {
            stop();
            if (stores.get(symbol) === store) stores.delete(symbol);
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
    stores.set(symbol, store);
    return store;
  };
}
