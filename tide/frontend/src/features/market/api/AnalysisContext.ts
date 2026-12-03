import { createContext } from "react";
import type { MarketContract } from "./types";
import type { AlignedMarketSeries } from "../model/seriesAnalysis";

export type AnalysisLoader = (
  contracts: MarketContract[],
  period: string,
  count: number,
  signal: AbortSignal,
) => Promise<AlignedMarketSeries>;

export const AnalysisLoaderContext = createContext<AnalysisLoader | undefined>(
  undefined,
);
