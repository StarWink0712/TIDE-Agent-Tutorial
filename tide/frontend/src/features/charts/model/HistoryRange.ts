import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { Candle } from "../../market/api/types";
import type { DataPacket } from "../../../shared/lib/readResource";

export interface HistoryRangeQuery {
  start: number;
  end: number;
}
export interface HistoryRangeResult extends HistoryRangeQuery {
  packet: DataPacket<Candle[]>;
}
export type HistoryRangeLoader = (
  symbol: string,
  period: string,
  query: HistoryRangeQuery,
  signal: AbortSignal,
) => Promise<HistoryRangeResult>;
export const HistoryRangeContext = createContext<
  HistoryRangeLoader | undefined
>(undefined);

const rangeSeconds: Record<string, number> = {
  分时: 60,
  "5分钟": 300,
  "15分钟": 900,
  "1小时": 3600,
  日K: 86400,
  周K: 86400,
  月K: 86400,
  年K: 86400,
};
export class HistoryRangeFailure extends Error {}
export function supportsHistoryRange(period: string): boolean {
  return period in rangeSeconds;
}
export function validateHistoryRange(
  period: string,
  query: HistoryRangeQuery,
): void {
  const seconds = rangeSeconds[period];
  if (!seconds) throw new HistoryRangeFailure("此图表周期不支持区间查询。");
  const span = (query.end - query.start) / 1000;
  if (!Number.isFinite(span) || span <= 0)
    throw new HistoryRangeFailure("结束时间必须晚于开始时间。");
  if (span > seconds * 12000 || span > 3660 * 86400)
    throw new HistoryRangeFailure(
      "区间超过 12000 个周期或 3660 天，请缩小范围。",
    );
  if (["周K", "月K", "年K"].includes(period)) {
    for (const time of [query.start, query.end]) {
      const local = new Date(time + 8 * 3600000);
      const midnight =
        local.getUTCHours() === 0 &&
        local.getUTCMinutes() === 0 &&
        local.getUTCSeconds() === 0 &&
        local.getUTCMilliseconds() === 0;
      let aligned, label;
      if (period === "周K") {
        aligned = local.getUTCDay() === 1;
        label = "周一";
      } else if (period === "月K") {
        aligned = local.getUTCDate() === 1;
        label = "月初";
      } else {
        aligned = local.getUTCMonth() === 0 && local.getUTCDate() === 1;
        label = "元旦";
      }
      if (!midnight || !aligned)
        throw new HistoryRangeFailure(
          `${period}起止时间须为北京时间${label}零点。`,
        );
    }
  }
}

export function historyRangeInputTime(value: string, period: string): number {
  if (period === "年K")
    return /^\d{4}$/.test(value)
      ? Date.parse(`${value}-01-01T00:00:00+08:00`)
      : Number.NaN;
  if (period === "月K") return Date.parse(`${value}-01T00:00:00+08:00`);
  if (period === "周K") return Date.parse(`${value}T00:00:00+08:00`);
  return Date.parse(`${value}:00+08:00`);
}

export function createHistoryRangeStore(
  symbol: string,
  period: string,
  loader?: HistoryRangeLoader,
) {
  let state: {
    result: HistoryRangeResult | null;
    pending: boolean;
    error: string | null;
  } = {
    result: null,
    pending: false,
    error: null,
  };
  let request: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: typeof state) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = () => {
    request?.abort();
    request = null;
    publish({ ...state, pending: false, error: null });
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async query(query: HistoryRangeQuery): Promise<HistoryRangeResult | null> {
      if (!loader || request) return null;
      const current = new AbortController();
      request = current;
      publish({ ...state, pending: true, error: null });
      try {
        validateHistoryRange(period, query);
        const result = await loader(symbol, period, query, current.signal);
        if (current.signal.aborted) return null;
        publish({ result, pending: false, error: null });
        return result;
      } catch (error) {
        if (!current.signal.aborted)
          publish({
            ...state,
            pending: false,
            error:
              error instanceof HistoryRangeFailure
                ? error.message
                : "历史区间查询失败，请稍后重试。",
          });
        return null;
      } finally {
        if (request === current) request = null;
      }
    },
    cancel,
    reset() {
      cancel();
      publish({ result: null, pending: false, error: null });
    },
  };
}

export function useHistoryRange(symbol: string, period: string) {
  const loader = useContext(HistoryRangeContext);
  const store = useMemo(
    () => createHistoryRangeStore(symbol, period, loader),
    [symbol, period, loader],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => () => store.cancel(), [store]);
  return {
    ...state,
    available: !!loader,
    supported: supportsHistoryRange(period),
    query: store.query,
    cancel: store.cancel,
    reset: store.reset,
  };
}
