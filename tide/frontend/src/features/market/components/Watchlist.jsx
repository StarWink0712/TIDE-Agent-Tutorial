import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice, formatChange } from "../../../shared/lib/format.js";
import WatchlistGroupSelect from "./WatchlistGroupSelect.jsx";
export default function Watchlist({
  favorites,
  visibleContracts,
  selectedId,
  openFavorites,
  searchRef,
  query,
  setQuery,
  group,
  setGroup,
  groups,
  sort,
  setSort,
  openContract,
  openResearch,
}) {
  return (
    <aside className="watchlist panel">
      <div className="panel-heading">
        <h2>
          我的自选<span className="count">{favorites.length}</span>
        </h2>
        <button
          className="icon-button"
          aria-label="管理自选合约"
          onClick={openFavorites}
        >
          <Icon name="plus" size={18} />
        </button>
      </div>
      <WatchlistGroupSelect />
      <label className="search-field">
        <Icon name="search" size={15} />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索名称 / 代码"
          aria-label="搜索自选合约"
        />
        <kbd>⌘ K</kbd>
      </label>
      <label className="watchlist-category">
        <span>品种</span>
        <select
          aria-label="自选品种分类"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        >
          {groups.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <div className="watchlist-columns">
        <span>合约 / 最新价</span>
        <button onClick={() => setSort(!sort)} aria-pressed={sort}>
          涨跌幅
          <Icon name="down" size={11} className={sort ? "sorted" : ""} />
        </button>
      </div>
      <div className="watchlist-items">
        {visibleContracts.map((contract) => (
          <div
            className={`watchlist-contract ${selectedId === contract.id ? "selected" : ""}`}
            key={contract.id}
          >
            <button
              className={`contract-row ${selectedId === contract.id ? "active" : ""}`}
              key={contract.id}
              onClick={() => openContract(contract.id)}
              aria-pressed={selectedId === contract.id}
            >
              <div className="contract-name">
                <strong>{contract.name}</strong>
                <small>{contract.code}</small>
              </div>
              <div className="contract-quote">
                <strong>
                  {formatPrice(contract.price, contract.decimals)}
                </strong>
                <span className={contract.change > 0 ? "up" : "down"}>
                  {formatChange(contract.change)}
                </span>
              </div>
            </button>
            <button
              className="market-ai-inline"
              aria-label={`AI 分析自选 ${contract.name} ${contract.code}`}
              title={`AI 分析 ${contract.name}`}
              onClick={() => openResearch(contract)}
            >
              AI
            </button>
          </div>
        ))}
        {visibleContracts.length === 0 && (
          <div className="no-results">
            <Icon name="search" size={24} />
            <p>{favorites.length ? "没有匹配的自选合约" : "还没有自选合约"}</p>
            <button
              className="text-button"
              onClick={() => {
                setQuery("");
                setGroup("全部");
                if (!favorites.length) openFavorites();
              }}
            >
              {favorites.length ? "清除筛选" : "添加合约"}
            </button>
          </div>
        )}
      </div>
      <button className="watchlist-footer" onClick={openFavorites}>
        <Icon name="sliders" size={14} />
        管理我的自选
        <Icon name="chevron" size={13} />
      </button>
    </aside>
  );
}
