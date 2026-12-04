import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice, formatChange } from "../../../shared/lib/format.js";
import { initialMarketFilters } from "../model/selectors.js";
function quoteValue(contract, key) {
  if (key === "change") return formatChange(contract.change);
  if (key === "volumeValue")
    return Number.isFinite(contract.volumeValue) ? contract.volume : "—";
  if (key === "positionValue")
    return Number.isFinite(contract.positionValue) ? contract.position : "—";
  if (key === "positionChange")
    return `${contract.positionChange > 0 ? "+" : ""}${formatPrice(contract.positionChange)}`;
  if (key === "changeAmount")
    return `${contract.changeAmount > 0 ? "+" : ""}${formatPrice(contract.changeAmount, contract.decimals)}`;
  return formatPrice(contract[key], contract.decimals);
}

export default function MarketQuoteTable({
  visible,
  quoteColumns,
  filters,
  setFilters,
  manualSorting,
  sortBy,
  selectedId,
  comparisonIds,
  toggleComparison,
  openContract,
  openResearch,
  favorites,
  toggleFavorite,
  alertAction,
}) {
  const sortDirection =
    filters.direction === "asc" ? "ascending" : "descending";
  return (
    <div className="quote-table-scroll">
      <table className="quote-table">
        <thead>
          <tr>
            <th scope="col" className="quote-symbol-cell">
              合约 / 勾选对比
            </th>
            <th scope="col">交易所</th>
            {quoteColumns.map((column) => (
              <th
                key={column.key}
                scope="col"
                aria-sort={
                  !manualSorting && filters.sortKey === column.key
                    ? sortDirection
                    : "none"
                }
              >
                <button onClick={() => sortBy(column.key)}>
                  {column.label}
                  <Icon
                    name="down"
                    size={11}
                    className={
                      !manualSorting && filters.sortKey === column.key
                        ? `sort-active ${filters.direction}`
                        : ""
                    }
                  />
                </button>
              </th>
            ))}
            <th scope="col">自选 / 提醒</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((contract) => {
            const priceClass =
              contract.change > 0 ? "up" : contract.change < 0 ? "down" : "";
            return (
              <tr
                key={contract.id}
                className={selectedId === contract.id ? "selected" : ""}
              >
                <td className="quote-symbol-cell">
                  <div className="quote-contract-actions">
                    <input
                      className="comparison-checkbox"
                      type="checkbox"
                      aria-label={`加入对比 ${contract.name} ${contract.code}`}
                      checked={comparisonIds.includes(contract.id)}
                      disabled={
                        comparisonIds.length >= 4 &&
                        !comparisonIds.includes(contract.id)
                      }
                      onChange={() => toggleComparison(contract.id)}
                    />
                    <button
                      className="contract-link"
                      onClick={() => openContract(contract.id)}
                      aria-label={`查看 ${contract.name} ${contract.code}`}
                    >
                      <strong>
                        {contract.name}
                        {contract.kind === "continuous" && (
                          <span className="instrument-kind-tag">主连</span>
                        )}
                      </strong>
                      <small>{contract.code}</small>
                    </button>
                    <button
                      className="market-ai-inline"
                      aria-label={`AI 分析 ${contract.name} ${contract.code}`}
                      title={`AI 分析 ${contract.name}`}
                      onClick={() => openResearch(contract)}
                    >
                      AI
                    </button>
                  </div>
                </td>
                <td>
                  <span className="exchange-text">{contract.exchange}</span>
                </td>
                {quoteColumns.map((column) => (
                  <td
                    key={column.key}
                    className={
                      ["price", "changeAmount"].includes(column.key)
                        ? priceClass
                        : ""
                    }
                  >
                    {column.key === "change" &&
                    Number.isFinite(contract.change) ? (
                      <span className={`quote-change-pill ${priceClass}`}>
                        {quoteValue(contract, column.key)}
                      </span>
                    ) : (
                      quoteValue(contract, column.key)
                    )}
                  </td>
                ))}
                <td>
                  <div className="quote-contract-actions">
                    <button
                      className={`icon-button favorite-button ${favorites.includes(contract.id) ? "is-favorite" : ""}`}
                      aria-label={`${favorites.includes(contract.id) ? "取消关注" : "关注"} ${contract.name} ${contract.code}`}
                      aria-pressed={favorites.includes(contract.id)}
                      onClick={() => toggleFavorite(contract.id)}
                    >
                      <Icon name="star" size={15} />
                    </button>
                    {alertAction(contract)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {visible.length === 0 && (
        <div className="market-empty">
          <Icon name="search" size={26} />
          <h3>没有符合条件的合约</h3>
          <p>调整交易所、品种或搜索条件，或查看全部合约。</p>
          <button
            className="button secondary"
            onClick={() => setFilters({ ...initialMarketFilters })}
          >
            查看全部合约
          </button>
        </div>
      )}
    </div>
  );
}
