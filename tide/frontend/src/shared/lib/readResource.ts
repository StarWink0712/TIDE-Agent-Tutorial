import { useEffect, useMemo, useSyncExternalStore } from "react";

export const failureMessages = {
  AUTH_REQUIRED: "认证失败，请检查登录信息。",
  FORBIDDEN: "没有访问权限，请检查服务授权。",
  DISCONNECTED: "连接已中断，请检查服务与网络。",
  TIMEOUT: "请求超时，请稍后重试。",
  UNAVAILABLE: "服务暂不可用，请稍后重试。",
  NOT_SUPPORTED: "此查询尚未接入。",
  OUT_OF_RANGE: "查询日期超出数据覆盖范围。",
  QUOTE_UNIT_UNKNOWN: "尚未取得该品种的报价单位。",
};
export type FailureCode = keyof typeof failureMessages;
export class ReadFailure extends Error {
  constructor(public code: FailureCode) {
    super(failureMessages[code]);
  }
}
export function safeFailure(error: unknown): FailureCode {
  return error instanceof ReadFailure ? error.code : "UNAVAILABLE";
}
export interface DataPacket<T> {
  data: T;
  updatedAt: string | null;
  freshness?: "waiting" | "fresh" | "stale";
  session?: "open" | "closed" | "no-updates";
  partial?: boolean;
}
export type ReadLoader<T> = (signal: AbortSignal) => Promise<DataPacket<T>>;
export interface ReadState<T> {
  packet: DataPacket<T> | null;
  pending: boolean;
  error: FailureCode | null;
  failedAt: string | null;
}

// One store per read scope. Aborted or superseded reads cannot publish a result.
export function createReadResource<T>(
  initial: DataPacket<T> | null,
  loader?: ReadLoader<T>,
) {
  let state: ReadState<T> = {
    packet: initial,
    pending: !!loader,
    error: null,
    failedAt: null,
  };
  let request: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: ReadState<T>) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async retry() {
      if (!loader || request) return;
      const current = new AbortController();
      request = current;
      publish({ ...state, pending: true });
      try {
        const packet = await loader(current.signal);
        if (!current.signal.aborted)
          publish({ packet, pending: false, error: null, failedAt: null });
      } catch (error) {
        if (!current.signal.aborted)
          publish({
            ...state,
            pending: false,
            error: safeFailure(error),
            failedAt: new Date().toISOString(),
          });
      } finally {
        if (request === current) request = null;
      }
    },
    abort() {
      request?.abort();
      request = null;
    },
  };
}

export function useReadResource<T>(
  initial: DataPacket<T> | null,
  loader?: ReadLoader<T>,
) {
  const store = useMemo(
    () => createReadResource(initial, loader),
    [initial, loader],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => {
    if (loader) void store.retry();
    return () => store.abort();
  }, [store, loader]);
  return { ...state, retry: loader ? store.retry : undefined };
}
