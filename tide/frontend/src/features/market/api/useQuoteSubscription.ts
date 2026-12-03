import { useEffect, useId } from "react";
import type { MarketDataSource } from "./types";

export function useQuoteSubscription(
  source: MarketDataSource,
  symbols: string[],
) {
  const owner = useId();
  const key = [...new Set(symbols)].sort().join("\n");
  const observe = source.observeQuotes;
  useEffect(
    () => observe?.(owner, key ? key.split("\n") : []),
    [observe, owner, key],
  );
}
