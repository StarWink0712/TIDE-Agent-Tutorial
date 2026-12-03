import Icon from "../../../shared/ui/Icon.jsx";
import WatchlistGroupSelect from "./WatchlistGroupSelect.jsx";
import NaturalLanguageFilter from "./NaturalLanguageFilter.jsx";
import { initialMarketFilters } from "../model/selectors.js";
export default function MarketQuoteFilters({
  filters,
  setFilters,
  favoriteCount,
  manualSorting,
  manualOrder,
  setManualOrder,
  filterTrigger,
  filterOpen,
  setFilterOpen,
  setDigestOpen,
  openFuturesResearch,
  setColumnsOpen,
  catalogGroups,
  exchanges,
  resultCount,
}) {
  const changeFilter = (key, value) =>
    setFilters((current) => ({ ...current, [key]: value }));
  return (
    <>
      <div className="quote-market-heading">
        <div className="market-scope-tabs">
          {[
            { label: "全市场", value: false },
            { label: "我的自选", value: true },
          ].map((scope) => (
            <button
              key={scope.label}
              className={filters.onlyFavorites === scope.value ? "active" : ""}
              aria-pressed={filters.onlyFavorites === scope.value}
              onClick={() => changeFilter("onlyFavorites", scope.value)}
            >
              {scope.label}
              {scope.value && <span className="count">{favoriteCount}</span>}
            </button>
          ))}
        </div>
        <div className="market-quote-tools">
          {filters.onlyFavorites && (
            <>
              <WatchlistGroupSelect />
              <button
                className="text-button"
                aria-pressed={manualSorting}
                onClick={() => setManualOrder(!manualOrder)}
              >
                手动顺序
              </button>
            </>
          )}
          <label className="search-field market-search">
            <Icon name="search" size={15} />
            <input
              aria-label="搜索市场合约"
              value={filters.query}
              placeholder="搜索合约名称 / 代码"
              onChange={(event) => changeFilter("query", event.target.value)}
            />
          </label>
          <button
            ref={filterTrigger}
            className="button secondary"
            aria-expanded={filterOpen}
            aria-controls="market-smart-filter"
            onClick={() => setFilterOpen((current) => !current)}
          >
            <Icon name="sliders" size={15} />
            智能筛选
          </button>
          <button
            className="button secondary"
            onClick={() => setDigestOpen(true)}
          >
            <Icon name="agent" size={15} />
            自选摘要
          </button>
          <button className="button secondary" onClick={openFuturesResearch}>
            <Icon name="chart" size={15} />
            期货研究
          </button>
          <button
            className="button secondary"
            onClick={() => setColumnsOpen(true)}
          >
            <Icon name="sliders" size={15} />
            列设置
          </button>
        </div>
      </div>
      {filterOpen && (
        <div className="market-filter-expansion" id="market-smart-filter">
          <NaturalLanguageFilter
            groups={catalogGroups}
            exchanges={exchanges}
            setFilters={setFilters}
            onApplied={() => {
              setFilterOpen(false);
              filterTrigger.current.focus();
            }}
          />
        </div>
      )}
      <div className="exchange-filters" aria-label="交易所筛选">
        {exchanges.map((exchange) => (
          <button
            key={exchange}
            className={filters.exchange === exchange ? "active" : ""}
            aria-pressed={filters.exchange === exchange}
            onClick={() => changeFilter("exchange", exchange)}
          >
            {exchange}
          </button>
        ))}
      </div>
      <div className="quote-secondary-filters">
        <div className="contract-kind" aria-label="合约类型">
          {[
            { label: "主力合约", value: "main" },
            { label: "全部月份", value: "future" },
            { label: "主力连续", value: "continuous" },
          ].map((kind) => (
            <button
              key={kind.value}
              className={filters.kind === kind.value ? "active" : ""}
              aria-pressed={filters.kind === kind.value}
              onClick={() => changeFilter("kind", kind.value)}
            >
              {kind.label}
            </button>
          ))}
        </div>
        <label>
          品种分类
          <select
            aria-label="品种分类"
            value={filters.group}
            onChange={(event) => changeFilter("group", event.target.value)}
          >
            {catalogGroups.map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
        </label>
        <span>{resultCount} 条结果</span>
        <button
          className="text-button"
          onClick={() => setFilters({ ...initialMarketFilters })}
        >
          <Icon name="reset" size={12} />
          重置筛选
        </button>
      </div>
    </>
  );
}
