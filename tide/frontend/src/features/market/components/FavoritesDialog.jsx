import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import { useMarketData } from "../api/MarketDataContext";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";
import { filterContracts } from "../model/selectors.js";

export default function FavoritesDialog({ onComplete }) {
  const market = useMarketWorkspace();
  const { contracts } = useMarketData();
  const storage = useLocalConfig();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const group = market.config.groups.find(
    (item) => item.id === market.watchlistGroupId,
  );
  const groupName =
    group?.name ||
    (market.watchlistGroupId === "ungrouped" ? "未分组" : "全部自选");
  const matches = filterContracts(contracts, query, "全部");
  const chosen = market.watchlistIds
    .map((id) => matches.find((item) => item.id === id))
    .filter(Boolean);
  const available = matches.filter(
    (item) => !market.watchlistIds.includes(item.id),
  );
  const selectGroup = (id) => {
    market.setWatchlistGroupId(id);
    setEditing(null);
    setDeleting(false);
    setError("");
    setQuery("");
  };
  const beginEdit = (id, title = "") => {
    setEditing({ id });
    setName(title);
    setError("");
    setDeleting(false);
  };
  const saveGroup = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (
      !trimmed ||
      trimmed.length > 40 ||
      ["全部自选", "未分组"].includes(trimmed) ||
      market.config.groups.some(
        (item) => item.id !== editing.id && item.name === trimmed,
      )
    ) {
      setError("请输入不重复的分组名称，最多 40 个字。");
      return;
    }
    const id = editing.id || crypto.randomUUID();
    if (
      await market.updateConfig((current) => ({
        ...current,
        groups: editing.id
          ? current.groups.map((item) =>
              item.id === id ? { ...item, name: trimmed } : item,
            )
          : [...current.groups, { id, name: trimmed, symbols: [] }],
      }))
    )
      selectGroup(id);
  };
  const toggle = (id) => {
    if (group) return market.toggleGroupMember(group.id, id);
    if (
      market.watchlistGroupId === "ungrouped" &&
      !market.watchlistIds.includes(id)
    )
      return market.updateConfig((current) => ({
        ...current,
        favorites: current.favorites.includes(id)
          ? current.favorites
          : [...current.favorites, id],
        groups: current.groups.map((item) => ({
          ...item,
          symbols: item.symbols.filter((symbol) => symbol !== id),
        })),
      }));
    return market.toggleFavorite(id);
  };
  return (
    <Modal
      title="管理自选"
      className="market-favorites-dialog"
      close={() => market.setFavoritesOpen(false)}
    >
      <div className="market-favorites-layout">
        <aside className="market-group-directory" aria-label="自选分组列表">
          {[
            { id: "all", name: "全部自选", count: market.favorites.length },
            { id: "ungrouped", name: "未分组" },
            ...market.config.groups.map((item) => ({
              ...item,
              count: item.symbols.length,
            })),
          ].map((item) => (
            <button
              key={item.id}
              aria-pressed={market.watchlistGroupId === item.id}
              onClick={() => selectGroup(item.id)}
            >
              <Icon name="layers" size={16} />
              <span>{item.name}</span>
              {item.count !== undefined && <small>{item.count}</small>}
            </button>
          ))}
          <button className="market-new-group" onClick={() => beginEdit(null)}>
            <Icon name="plus" size={16} />
            新建分组
          </button>
        </aside>
        <div className="market-favorites-main">
          <header>
            <h3>
              {groupName}
              <span className="count">{chosen.length}</span>
            </h3>
            {group && (
              <div>
                <button
                  className="text-button"
                  onClick={() => beginEdit(group.id, group.name)}
                >
                  重命名
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setDeleting(true);
                    setEditing(null);
                  }}
                >
                  删除分组
                </button>
              </div>
            )}
          </header>
          {editing && (
            <form className="market-inline-form" onSubmit={saveGroup}>
              <input
                aria-label="分组名称"
                autoFocus
                maxLength={40}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
                placeholder="分组名称"
              />
              <button className="button primary" type="submit">
                保存分组
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setEditing(null)}
              >
                取消
              </button>
            </form>
          )}
          {deleting && group && (
            <div className="market-group-confirm">
              <p>删除「{group.name}」？组内合约仍保留在全部自选中。</p>
              <button
                className="button secondary"
                onClick={() => setDeleting(false)}
              >
                取消
              </button>
              <button
                className="button primary"
                onClick={async () => {
                  if (
                    await market.updateConfig((current) => ({
                      ...current,
                      groups: current.groups.filter(
                        (item) => item.id !== group.id,
                      ),
                    }))
                  )
                    selectGroup("all");
                }}
              >
                确认删除分组
              </button>
            </div>
          )}
          {(error || storage.error) && (
            <p className="intelligence-error" role="alert">
              {error || storage.error}
            </p>
          )}
          <label className="search-field modal-search">
            <Icon name="search" size={17} />
            <input
              aria-label="搜索可添加合约"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索名称、代码或交易所"
            />
          </label>
          <div className="market-favorites-scroll">
            <section aria-label="已选合约">
              {chosen.map((contract) => {
                const index = market.watchlistIds.indexOf(contract.id);
                return (
                  <div
                    key={contract.id}
                    className="market-favorite-row"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", contract.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      market.reorderFavorite(
                        market.watchlistGroupId,
                        event.dataTransfer.getData("text/plain"),
                        contract.id,
                      );
                    }}
                  >
                    <span className="market-drag-handle" aria-hidden="true">
                      ⠿
                    </span>
                    <span className="market-favorite-name">
                      <strong>{contract.name}</strong>
                      <small>
                        {contract.code} · {contract.exchange}
                      </small>
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`上移 ${contract.code}`}
                      disabled={index === 0}
                      onClick={() =>
                        market.reorderFavorite(
                          market.watchlistGroupId,
                          contract.id,
                          market.watchlistIds[index - 1],
                        )
                      }
                    >
                      <Icon name="down" size={15} className="market-move-up" />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`下移 ${contract.code}`}
                      disabled={index === market.watchlistIds.length - 1}
                      onClick={() =>
                        market.reorderFavorite(
                          market.watchlistGroupId,
                          contract.id,
                          market.watchlistIds[index + 1],
                        )
                      }
                    >
                      <Icon name="down" size={15} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`移除 ${contract.name} ${contract.code}`}
                      onClick={() => toggle(contract.id)}
                    >
                      <Icon name="close" size={15} />
                    </button>
                  </div>
                );
              })}
              {!chosen.length && (
                <p className="market-list-empty">
                  {query ? "没有匹配的已选合约" : "从下方添加合约"}
                </p>
              )}
            </section>
            {available.length > 0 && (
              <section aria-label="可添加合约">
                <h4>添加合约</h4>
                {available.map((contract) => (
                  <button
                    className="market-add-contract"
                    key={contract.id}
                    aria-label={`添加 ${contract.name} ${contract.code}`}
                    onClick={() => toggle(contract.id)}
                  >
                    <span className="market-favorite-name">
                      <strong>{contract.name}</strong>
                      <small>
                        {contract.code} · {contract.exchange}
                      </small>
                    </span>
                    <Icon name="plus" size={16} />
                  </button>
                ))}
              </section>
            )}
            {!chosen.length && !available.length && (
              <p className="market-list-empty">没有匹配的合约</p>
            )}
          </div>
        </div>
      </div>
      <div className="modal-footer">
        <span>共 {market.favorites.length} 个自选合约</span>
        <button
          className="button primary"
          disabled={storage.pending || storage.loading}
          onClick={async () => {
            if (!(await storage.flush())) return;
            market.setFavoritesOpen(false);
            onComplete();
          }}
        >
          完成
        </button>
      </div>
    </Modal>
  );
}
