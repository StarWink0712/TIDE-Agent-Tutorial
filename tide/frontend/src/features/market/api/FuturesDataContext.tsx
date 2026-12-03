import { createContext, useContext, useMemo } from "react";
import { useReadResource } from "../../../shared/lib/readResource";
import type {
  FuturesDataSource,
  FuturesDataset,
  FuturesQuery,
} from "./futures";

export const FuturesDataContext = createContext<FuturesDataSource | null>(null);
export const useFuturesSource = () => useContext(FuturesDataContext);
export function useFuturesQuery(query: FuturesQuery | null) {
  const source = useFuturesSource();
  const loader = useMemo(
    () =>
      source && query
        ? (signal: AbortSignal) => source.query(query, signal)
        : undefined,
    [source, query],
  );
  return useReadResource<FuturesDataset>(null, loader);
}
