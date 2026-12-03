import { useState } from "react";
import type { MarketDataSource } from "../api/types";
import { useSeriesAnalysis } from "./useSeriesAnalysis";

export function useWatchlistDigest(
  data: MarketDataSource,
  favorites: string[],
) {
  const [count, setCount] = useState(20);
  const analysis = useSeriesAnalysis(
    data,
    data.contracts.filter((item) => favorites.includes(item.id)),
    "日K",
    count,
  );
  const changeCount = (value: number) => {
    setCount(value);
    analysis.clear();
  };
  return {
    count,
    changeCount,
    ...analysis,
  };
}
