import {
  createContext,
  useContext,
  useState,
  type PropsWithChildren,
} from "react";
import { useMarketData } from "../api/MarketDataContext";
import { initialMarketFilters } from "./selectors.js";
import { useWatchlistDigest } from "./useWatchlistDigest";
import { useFilterPresets } from "./useFilterPresets";
import { useConfigSection } from "../../../shared/lib/LocalConfig";
import { groupSymbols, parseMarketConfig } from "./workspaceConfig";
import { moveItem } from "../../../shared/lib/configValidation";

function useMarketController() {
  const data = useMarketData();
  const [filters, setFilters] = useState(initialMarketFilters);
  const [config, updateConfig] = useConfigSection("market", parseMarketConfig);
  const { favorites } = config;
  const [selectedGroupId, setSelectedGroupId] = useState("all");
  const watchlistGroupId = [
    "all",
    "ungrouped",
    ...config.groups.map(({ id }) => id),
  ].includes(selectedGroupId)
    ? selectedGroupId
    : "all";
  const watchlistIds = groupSymbols(config, watchlistGroupId);
  const [comparisonScope, setComparisonScope] = useState({
    period: "日K",
    count: 20,
  });
  const digest = useWatchlistDigest(data, favorites);
  const filterPresets = useFilterPresets();
  const [lastViewedSymbol, setLastViewedSymbol] = useState(
    () => data.contracts[0]?.id || "",
  );
  const [group, setGroup] = useState("全部");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(false);
  const [focus, setFocus] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);
  const toggleComparison = (id: string) =>
    setComparisonIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return current.length < 4 ? [...current, id] : current;
    });
  const toggleFavorite = (id: string) =>
    updateConfig((current) =>
      current.favorites.includes(id)
        ? {
            ...current,
            favorites: current.favorites.filter((item) => item !== id),
            groups: current.groups.map((item) => ({
              ...item,
              symbols: item.symbols.filter((symbol) => symbol !== id),
            })),
          }
        : { ...current, favorites: [...current.favorites, id] },
    );
  const toggleGroupMember = (groupId: string, symbol: string) =>
    updateConfig((current) => ({
      ...current,
      favorites: current.favorites.includes(symbol)
        ? current.favorites
        : [...current.favorites, symbol],
      groups: current.groups.map((item) =>
        item.id !== groupId
          ? item
          : {
              ...item,
              symbols: item.symbols.includes(symbol)
                ? item.symbols.filter((id) => id !== symbol)
                : [...item.symbols, symbol],
            },
      ),
    }));
  const reorderFavorite = (groupId: string, symbol: string, target: string) =>
    updateConfig((current) => {
      const ids = groupSymbols(current, groupId);
      const from = ids.indexOf(symbol),
        to = ids.indexOf(target);
      if (from < 0 || to < 0 || from === to) return current;
      const ordered = moveItem(ids, from, to);
      if (groupId === "all") return { ...current, favorites: ordered };
      if (groupId === "ungrouped") {
        let index = 0;
        return {
          ...current,
          favorites: current.favorites.map((id) =>
            ids.includes(id) ? ordered[index++] : id,
          ),
        };
      }
      return {
        ...current,
        groups: current.groups.map((item) =>
          item.id === groupId ? { ...item, symbols: ordered } : item,
        ),
      };
    });
  const openFavorites = () => setFavoritesOpen(true);
  return {
    config,
    updateConfig,
    watchlistGroupId,
    setWatchlistGroupId: setSelectedGroupId,
    watchlistIds,
    toggleGroupMember,
    reorderFavorite,
    comparisonScope,
    setComparisonScope,
    filters,
    setFilters,
    favorites,
    toggleFavorite,
    lastViewedSymbol: lastViewedSymbol || data.contracts[0]?.id || "",
    setLastViewedSymbol,
    group,
    setGroup,
    query,
    setQuery,
    sort,
    setSort,
    focus,
    setFocus,
    favoritesOpen,
    setFavoritesOpen,
    openFavorites,
    comparisonIds,
    setComparisonIds,
    toggleComparison,
    digest,
    filterPresets,
  };
}
const MarketWorkspaceContext = createContext<ReturnType<
  typeof useMarketController
> | null>(null);
export function MarketWorkspaceProvider({ children }: PropsWithChildren) {
  const value = useMarketController();
  return (
    <MarketWorkspaceContext value={value}>{children}</MarketWorkspaceContext>
  );
}
export function useMarketWorkspace() {
  const value = useContext(MarketWorkspaceContext);
  if (!value) throw new Error("MarketWorkspaceProvider is required");
  return value;
}
