export interface ChartContract {
  id: string;
  name: string;
  price: number;
  change: number;
  tick: number;
  decimals: number;
  position: string;
  underlyingId?: string;
}
export interface MarketContract extends ChartContract {
  code: string;
  exchange: string;
  exchangeId: string;
  group: string;
  unit: string;
  multiplier: string;
  volume: string;
  kind: string;
  isMain: boolean;
  productKey: string;
  expiryDate: string | null;
  previousSettlement: number;
  changeAmount: number;
  open: number;
  high: number;
  low: number;
  upperLimit: number;
  lowerLimit: number;
  volumeValue: number;
  positionValue: number;
  positionChange: number;
  tradingStatus: string;
}
export interface Candle {
  closed?: boolean | null;
  timeNs?: string;
  time: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  openInterest: number;
}
export interface DepthLevel {
  level: number;
  price: number;
  volume: number;
}
export interface Tick {
  id?: string;
  sourceTime?: string;
  time: string;
  price: number;
  volumeDelta: number;
  positionChange: number;
  cumulativeVolume: number;
  position: number;
}
export interface TradingSession {
  label: string;
  time: string;
  current?: boolean;
}
// Frontend snapshot contract; this does not define the backend HTTP or stream protocol.
export interface MarketDataSource {
  observeQuotes?(owner: string, symbols: string[]): () => void;
  quoteUpdatedAt?(symbol: string): string | null;
  contracts: MarketContract[];
  groups: string[];
  exchanges: string[];
  initialFavorites: string[];
  getCandles(contract: ChartContract, period: string): Candle[];
  getOrderBook(contract: MarketContract): {
    asks: DepthLevel[];
    bids: DepthLevel[];
  };
  getTicks(contract: MarketContract, count: number): Tick[];
  getTradingSessions(contract: MarketContract): TradingSession[];
}
