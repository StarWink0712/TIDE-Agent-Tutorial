import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
export default function WatchlistGroupSelect() {
  const market = useMarketWorkspace();
  return (
    <select
      className="market-watchlist-select"
      aria-label="自选分组"
      value={market.watchlistGroupId}
      onChange={(event) => market.setWatchlistGroupId(event.target.value)}
    >
      <option value="all">全部自选</option>
      <option value="ungrouped">未分组</option>
      {market.config.groups.map((group) => (
        <option key={group.id} value={group.id}>
          {group.name}
        </option>
      ))}
    </select>
  );
}
