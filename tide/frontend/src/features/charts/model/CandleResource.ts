import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { BarStreamFactory } from "../api/barStreams";
import type {
  Candle,
  ChartContract,
  MarketDataSource,
} from "../../market/api/types";
import {
  useReadResource,
  type DataPacket,
  type ReadState,
} from "../../../shared/lib/readResource";

export type CandleLoader = (
  contract: ChartContract,
  period: string,
  signal: AbortSignal,
) => Promise<DataPacket<Candle[]>>;
export const CandleLoaderContext = createContext<CandleLoader | undefined>(
  undefined,
);
export const CandleStreamContext = createContext<BarStreamFactory | undefined>(
  undefined,
);
const idle: ReadState<Candle[]> = {
  packet: null,
  pending: false,
  error: null,
  failedAt: null,
};
const idleSnapshot = () => idle;
const idleSubscribe = () => () => {};
export function useCandleResource(
  source: MarketDataSource,
  contract: ChartContract,
  period: string,
) {
  const load = useContext(CandleLoaderContext);
  const streamFactory = useContext(CandleStreamContext);
  const symbol = contract.id;
  const stream = useMemo(
    () => streamFactory?.(symbol, period),
    [streamFactory, symbol, period],
  );
  const live = useSyncExternalStore(
    stream?.subscribe || idleSubscribe,
    stream?.getSnapshot || idleSnapshot,
  );
  const initial = useMemo(() => {
    if (load || stream) return null;
    const data = source.getCandles(contract, period);
    return {
      data,
      updatedAt: data.length
        ? new Date(data[data.length - 1].time).toISOString()
        : null,
    };
  }, [source, contract, period, load, stream]);
  const loader = useMemo(
    () =>
      load && !stream
        ? (signal: AbortSignal) => load(contract, period, signal)
        : undefined,
    [load, contract, period, stream],
  );
  const resource = useReadResource(initial, loader);
  return stream ? { ...live, retry: stream.retry } : resource;
}
