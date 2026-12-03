export { initialMarketFilters } from "./filters";
export function filterContracts(items, query, group) {
  const keyword = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (group === "全部" || item.group === group) &&
      `${item.name} ${item.id} ${item.exchange}`
        .toLowerCase()
        .includes(keyword),
  );
}

export function selectMarketContracts(items, filters, favorites) {
  const query = filters.query.trim().toLowerCase();
  const matching = items.filter((contract) => {
    const smart = filters.smart;
    if (
      (smart.priceDirection !== "any" || smart.minChange !== null) &&
      !Number.isFinite(contract.change)
    )
      return false;
    if (
      smart.positionDirection !== "any" &&
      !Number.isFinite(contract.positionChange)
    )
      return false;
    if (smart.minVolume !== null && !Number.isFinite(contract.volumeValue))
      return false;
    if (smart.priceDirection === "up" && contract.change <= 0) return false;
    if (smart.priceDirection === "down" && contract.change >= 0) return false;
    if (smart.positionDirection === "increase" && contract.positionChange <= 0)
      return false;
    if (smart.positionDirection === "decrease" && contract.positionChange >= 0)
      return false;
    if (smart.minChange !== null && contract.change <= smart.minChange)
      return false;
    if (smart.minVolume !== null && contract.volumeValue <= smart.minVolume)
      return false;
    if (filters.kind === "main" && !contract.isMain) return false;
    if (filters.kind === "future" && contract.kind !== "future") return false;
    if (filters.kind === "continuous" && contract.kind !== "continuous")
      return false;
    if (filters.onlyFavorites && !favorites.includes(contract.id)) return false;
    if (
      filters.exchange !== "全部交易所" &&
      contract.exchange !== filters.exchange
    )
      return false;
    if (filters.group !== "全部" && contract.group !== filters.group)
      return false;
    return `${contract.name} ${contract.id}`.toLowerCase().includes(query);
  });
  return matching.sort((a, b) => {
    const aKnown = Number.isFinite(a[filters.sortKey]);
    const bKnown = Number.isFinite(b[filters.sortKey]);
    if (!aKnown || !bKnown) return Number(bKnown) - Number(aKnown);
    return (
      (a[filters.sortKey] - b[filters.sortKey]) *
      (filters.direction === "asc" ? 1 : -1)
    );
  });
}
