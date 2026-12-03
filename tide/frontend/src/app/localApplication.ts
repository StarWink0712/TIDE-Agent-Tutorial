import type { MarketDataSource } from "../features/market/api/types";
import { requestJson } from "../shared/api/http";

export const emptyMarketData: MarketDataSource = {
  contracts: [],
  exchanges: [],
  groups: [],
  initialFavorites: [],
  getCandles: () => [],
  getOrderBook: () => ({ asks: [], bids: [] }),
  getTicks: () => [],
  getTradingSessions: () => [],
};

export async function initializeLocalSession(): Promise<void> {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get("tide_token");
  if (token) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    );
    await requestJson("/api/v1/session", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  }
  await requestJson("/api/v1/system/status");
}
