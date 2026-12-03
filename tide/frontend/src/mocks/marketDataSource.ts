import { initialFavorites, generateCandles } from "./market.js";
import {
  marketContracts,
  catalogGroups,
  exchanges,
  generateOrderBook,
  generateTicks,
  tradingSessions,
} from "./marketCatalog.js";
import type { MarketDataSource } from "../features/market/api/types";

export const mockMarketData: MarketDataSource = {
  contracts: marketContracts,
  groups: catalogGroups,
  exchanges,
  initialFavorites,
  getCandles: generateCandles,
  getOrderBook: generateOrderBook,
  getTicks: generateTicks,
  getTradingSessions: tradingSessions,
};
