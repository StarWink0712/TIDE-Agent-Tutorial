import MarketSummary from "./components/MarketSummary.jsx";
import MarketQuoteFilters from "./components/MarketQuoteFilters.jsx";
import MarketQuoteTable from "./components/MarketQuoteTable.jsx";
import ComparisonDock from "./components/ComparisonDock.jsx";
import Icon from "../../shared/ui/Icon.jsx";
import DataState, { statusTime } from "../../shared/ui/DataState.jsx";
import { useMarketResource } from "./api/MarketDataContext";
import { useWorkspaceLayout } from "../../shared/ui/WorkspaceLayoutContext";
import { useRef, useState } from "react";
import Modal from "../../shared/ui/Modal.jsx";
import { useMarketWorkspace } from "./model/MarketWorkspaceContext";
import WatchlistDigest from "./components/WatchlistDigest.jsx";
import ComparisonDialog from "./components/ComparisonDialog.jsx";
import SmartFilterChips from "./components/SmartFilterChips.jsx";
import QuoteColumnEditor from "./components/QuoteColumnEditor.jsx";
import ComparisonPresets from "./components/ComparisonPresets.jsx";
import { quoteColumnDefinitions } from "./model/workspaceConfig";
import { selectMarketContracts } from "./model/selectors.js";
import { useQuoteSubscription } from "./api/useQuoteSubscription";

export default function MarketOverview({
  openFuturesResearch,
  dataSource,
  favorites,
  toggleFavorite,
  filters,
  setFilters,
  openContract,
  selectedId,
  manageFavorites,
  openResearch,
  openRangeResearch,
  openDigestInAssistant,
  createBoardFromComparison,
  askAssistantWithComparison,
  configureConnection,
  alertAction,
}) {
  const resource = useMarketResource();
  const panels = useWorkspaceLayout();
  const {
    comparisonIds,
    toggleComparison,
    setComparisonIds,
    config,
    watchlistIds,
  } = useMarketWorkspace();
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [manualOrder, setManualOrder] = useState(true);
  const quoteColumns = config.columns
    .filter((column) => column.visible)
    .map((column) =>
      quoteColumnDefinitions.find(({ key }) => key === column.key),
    );
  const [comparing, setComparing] = useState(false);
  const [pagination, setPagination] = useState({ key: "", page: 0 });
  const [filterOpen, setFilterOpen] = useState(false);
  const [digestOpen, setDigestOpen] = useState(false);
  const filterTrigger = useRef(null);
  const compared = comparisonIds
    .map((id) => dataSource.contracts.find((contract) => contract.id === id))
    .filter(Boolean);
  const {
    contracts: marketContracts,
    groups: catalogGroups,
    exchanges,
  } = dataSource;
  const visible = selectMarketContracts(marketContracts, filters, watchlistIds);
  const manualSorting = filters.onlyFavorites && manualOrder;
  if (manualSorting)
    visible.sort(
      (a, b) => watchlistIds.indexOf(a.id) - watchlistIds.indexOf(b.id),
    );
  const pageKey = JSON.stringify([filters, watchlistIds, manualSorting]);
  const pages = Math.max(1, Math.ceil(visible.length / 100));
  const page =
    pagination.key === pageKey ? Math.min(pagination.page, pages - 1) : 0;
  const rows = visible.slice(page * 100, (page + 1) * 100);
  useQuoteSubscription(dataSource, [
    ...marketContracts
      .filter((contract) => contract.isMain)
      .slice(0, 128)
      .map((contract) => contract.id),
    ...rows.map((contract) => contract.id),
    ...comparisonIds,
  ]);
  const sortBy = (key) => {
    setManualOrder(false);
    setFilters((current) => ({
      ...current,
      sortKey: key,
      direction:
        current.sortKey === key && current.direction === "desc"
          ? "asc"
          : "desc",
    }));
  };

  const dataReady = !!resource.packet && marketContracts.length > 0;
  const overviewActions = (
    <>
      <button
        className={`button secondary ${panels.layout.rankingsOpen ? "selected" : ""}`}
        aria-expanded={panels.layout.rankingsOpen}
        aria-controls="market-rankings"
        disabled={panels.disabled}
        onClick={() =>
          panels.change({ rankingsOpen: !panels.layout.rankingsOpen })
        }
      >
        <Icon name="layers" size={14} />
        行情排行
      </button>
      <span className="snapshot">
        <Icon name="clock" size={13} />
        {statusTime(resource.packet?.updatedAt)}
      </span>
      <button className="button secondary" onClick={manageFavorites}>
        <Icon name="star" size={14} />
        管理自选
      </button>
      <button
        className="button primary"
        onClick={() => openContract(selectedId)}
      >
        <Icon name="chart" size={15} />
        进入看盘
      </button>
    </>
  );

  return (
    <main className="market-overview">
      <h1 className="visually-hidden">市场总览</h1>
      {!dataReady && (
        <section className="market-overview-toolbar">
          <div className="market-overview-actions">{overviewActions}</div>
        </section>
      )}
      <DataState
        resource={resource}
        title="行情数据"
        sessionNotice="footer"
        empty={!marketContracts.length}
        configure={configureConnection}
      >
        <MarketSummary
          contracts={marketContracts}
          exchanges={exchanges}
          favoriteCount={favorites.length}
          openContract={openContract}
          showRankings={panels.layout.rankingsOpen}
          actions={overviewActions}
        />
        <section className="quote-market panel" aria-label="市场报价表">
          <MarketQuoteFilters
            filters={filters}
            setFilters={setFilters}
            favoriteCount={favorites.length}
            manualSorting={manualSorting}
            manualOrder={manualOrder}
            setManualOrder={setManualOrder}
            filterTrigger={filterTrigger}
            filterOpen={filterOpen}
            setFilterOpen={setFilterOpen}
            setDigestOpen={setDigestOpen}
            openFuturesResearch={openFuturesResearch}
            setColumnsOpen={setColumnsOpen}
            catalogGroups={catalogGroups}
            exchanges={exchanges}
            resultCount={visible.length}
          />
          <SmartFilterChips filters={filters} setFilters={setFilters} />
          {config.comparisons.length > 0 && (
            <ComparisonPresets onLoad={() => setComparing(true)} />
          )}
          <MarketQuoteTable
            visible={rows}
            quoteColumns={quoteColumns}
            filters={filters}
            setFilters={setFilters}
            manualSorting={manualSorting}
            sortBy={sortBy}
            selectedId={selectedId}
            comparisonIds={comparisonIds}
            toggleComparison={toggleComparison}
            openContract={openContract}
            openResearch={openResearch}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            alertAction={alertAction}
          />
          <div className="quote-table-footer">
            <span>数量单位：手</span>
            {pages > 1 && (
              <div className="market-pagination" aria-label="报价分页">
                <button
                  className="text-button"
                  disabled={page === 0}
                  onClick={() =>
                    setPagination({ key: pageKey, page: page - 1 })
                  }
                >
                  上一页
                </button>
                <span>
                  {page + 1} / {pages}
                </span>
                <button
                  className="text-button"
                  disabled={page + 1 >= pages}
                  onClick={() =>
                    setPagination({ key: pageKey, page: page + 1 })
                  }
                >
                  下一页
                </button>
              </div>
            )}
            <span>
              {filters.kind === "continuous"
                ? "主连是连续观察序列，可在详情中查看对应合约"
                : "点击合约查看图表、盘口与 Tick 明细"}
            </span>
          </div>
        </section>
      </DataState>
      {digestOpen && (
        <Modal
          title="自选变化摘要"
          className="market-digest-drawer"
          closeLabel="关闭自选摘要"
          close={() => setDigestOpen(false)}
        >
          <WatchlistDigest
            openRangeResearch={(...args) => {
              setDigestOpen(false);
              openRangeResearch(...args);
            }}
          />
          <div className="market-drawer-footer">
            <button className="button primary" onClick={openDigestInAssistant}>
              在助手中继续研究
              <Icon name="arrow" size={15} />
            </button>
          </div>
        </Modal>
      )}
      {comparisonIds.length > 0 && (
        <ComparisonDock
          comparisonIds={comparisonIds}
          compared={compared}
          toggleComparison={toggleComparison}
          clear={() => setComparisonIds([])}
          open={() => setComparing(true)}
          createBoard={
            createBoardFromComparison
              ? () => createBoardFromComparison(comparisonIds)
              : undefined
          }
          askAssistant={
            askAssistantWithComparison
              ? () => askAssistantWithComparison(compared)
              : undefined
          }
        />
      )}
      {comparing && (
        <ComparisonDialog
          key={comparisonIds.join(",")}
          contracts={compared}
          dataSource={dataSource}
          close={() => setComparing(false)}
          openRangeResearch={openRangeResearch}
        />
      )}
      {columnsOpen && <QuoteColumnEditor close={() => setColumnsOpen(false)} />}
    </main>
  );
}
