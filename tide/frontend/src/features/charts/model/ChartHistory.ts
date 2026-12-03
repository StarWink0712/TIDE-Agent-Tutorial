import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { Candle, ChartContract } from "../../market/api/types";
import {
  safeFailure,
  type FailureCode,
} from "../../../shared/lib/readResource";
import { mergeHistory } from "./chartTools";

export type HistoryLoader = (
  symbol: string,
  period: string,
  before: number,
  signal: AbortSignal,
) => Promise<{
  candles: Candle[];
  hasMore: boolean;
  historyLimitReached?: boolean;
}>;
export const HistoryLoaderContext = createContext<HistoryLoader | undefined>(
  undefined,
);
export function createHistoryStore(
  initial: Candle[],
  load?: (before: number, signal: AbortSignal) => ReturnType<HistoryLoader>,
) {
  let state: {
    candles: Candle[];
    pending: boolean;
    error: FailureCode | null;
    hasMore: boolean;
    historyLimitReached: boolean;
  } = {
    candles: initial,
    pending: false,
    error: null,
    hasMore: !!load,
    historyLimitReached: false,
  };
  let request: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: typeof state) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getSnapshot: () => state,
    replaceLatest(candles: Candle[]) {
      publish({
        ...state,
        candles: candles.length ? mergeHistory(candles, state.candles) : [],
      });
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async loadEarlier() {
      if (!load || request || !state.hasMore || !state.candles.length) return;
      const current = new AbortController();
      request = current;
      publish({ ...state, pending: true });
      try {
        const result = await load(state.candles[0].time, current.signal);
        if (current.signal.aborted) return;
        const candles = mergeHistory(state.candles, result.candles);
        publish({
          candles,
          pending: false,
          error: null,
          hasMore: result.hasMore && candles.length > state.candles.length,
          historyLimitReached: result.historyLimitReached || false,
        });
      } catch (error) {
        if (!current.signal.aborted)
          publish({ ...state, pending: false, error: safeFailure(error) });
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
const emptyCandles: Candle[] = [];
export function useChartHistory(
  initial: Candle[] | undefined,
  contract: ChartContract,
  period: string,
) {
  const loader = useContext(HistoryLoaderContext);
  const symbol = contract.id;
  const store = useMemo(
    () =>
      createHistoryStore(
        emptyCandles,
        loader
          ? (before, signal) => loader(symbol, period, before, signal)
          : undefined,
      ),
    [symbol, period, loader],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(
    () => store.replaceLatest(initial || emptyCandles),
    [store, initial],
  );
  useEffect(() => () => store.abort(), [store]);
  return { ...state, available: !!loader, loadEarlier: store.loadEarlier };
}
