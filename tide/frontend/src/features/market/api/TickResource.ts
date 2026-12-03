import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { ReadState } from "../../../shared/lib/readResource";
import type { Tick, MarketContract, MarketDataSource } from "./types";
import type { TickStreamFactory } from "./tickStreams";

export const TickStreamContext = createContext<TickStreamFactory | undefined>(
  undefined,
);
const idle: ReadState<Tick[]> = {
  packet: null,
  pending: false,
  error: null,
  failedAt: null,
};
const idleSnapshot = () => idle;
const idleSubscribe = () => () => {};

export function useTickResource(
  source: MarketDataSource,
  contract: MarketContract,
  active: boolean,
) {
  const factory = useContext(TickStreamContext);
  const symbol = contract.id;
  const stream = useMemo(
    () =>
      factory && active && contract.kind === "future"
        ? factory(symbol)
        : undefined,
    [factory, active, symbol, contract.kind],
  );
  const live = useSyncExternalStore(
    stream?.subscribe || idleSubscribe,
    stream?.getSnapshot || idleSnapshot,
  );
  const preview = useMemo(
    () =>
      factory ? null : { data: source.getTicks(contract, 50), updatedAt: null },
    [source, contract, factory],
  );
  return stream
    ? { ...live, retry: stream.retry }
    : { ...idle, packet: preview };
}
