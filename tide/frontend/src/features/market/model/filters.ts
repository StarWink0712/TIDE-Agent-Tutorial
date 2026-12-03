export interface SmartConditions {
  priceDirection: "any" | "up" | "down";
  positionDirection: "any" | "increase" | "decrease";
  minChange: number | null;
  minVolume: number | null;
}
export interface MarketFilters {
  exchange: string;
  group: string;
  kind: string;
  query: string;
  onlyFavorites: boolean;
  sortKey: string;
  direction: string;
  smart: SmartConditions;
}
export const emptySmartConditions: SmartConditions = {
  priceDirection: "any",
  positionDirection: "any",
  minChange: null,
  minVolume: null,
};
export const initialMarketFilters: MarketFilters = {
  exchange: "全部交易所",
  group: "全部",
  kind: "main",
  query: "",
  onlyFavorites: false,
  sortKey: "change",
  direction: "desc",
  smart: emptySmartConditions,
};
