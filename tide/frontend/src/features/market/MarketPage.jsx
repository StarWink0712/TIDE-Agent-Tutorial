import { useEffect, useEffectEvent, useRef } from "react";
import Icon from "../../shared/ui/Icon.jsx";
import ChartAnalysis from "../charts/ChartAnalysis.jsx";
import { useChartSettings } from "../charts/model/ChartSettingsContext";
import { useMarketWorkspace } from "./model/MarketWorkspaceContext";
import { useMarketData, useMarketResource } from "./api/MarketDataContext";
import DataState, { statusTime } from "../../shared/ui/DataState.jsx";
import { filterContracts } from "./model/selectors.js";
import ContractDetails, { OrderBook } from "./components/ContractDetails.jsx";
import Watchlist from "./components/Watchlist.jsx";
import InstrumentSummary from "./components/InstrumentSummary.jsx";
import MarketStrip from "./components/MarketStrip.jsx";
import LayoutTools from "../charts/components/LayoutTools.jsx";
import MultiChartWorkspace from "../charts/components/MultiChartWorkspace.jsx";
import { resolveLayout } from "../charts/model/chartTools";
import { useFuturesSource } from "./api/FuturesDataContext";
import { isExpiredContract } from "./model/futuresResearch";
import { useQuoteSubscription } from "./api/useQuoteSubscription";
import { useWorkspaceLayout } from "../../shared/ui/WorkspaceLayoutContext";
import PanelResizeHandle, {
  usePanelWidth,
} from "../../shared/ui/PanelResizeHandle";
import { panelLimits } from "../../shared/ui/workspaceLayout";

export default function MarketPage({
  selected,
  openContract,
  back,
  openTrading,
  showAgent,
  setShowAgent,
  researchPanel,
  openResearch,
  openRangeResearch,
  configureConnection,
  alertAction,
}) {
  const dataSource = useMarketData();
  const futuresSource = useFuturesSource();
  const expired = isExpiredContract(selected, futuresSource?.tradingDay);
  const resource = useMarketResource();
  const {
    favorites,
    toggleFavorite,
    query,
    setQuery,
    group,
    setGroup,
    sort,
    setSort,
    focus,
    setFocus,
    favoritesOpen,
    openFavorites,
    watchlistIds,
  } = useMarketWorkspace();
  const chart = useChartSettings();
  const {
    period,
    setPeriod,
    settings: chartSettings,
    setSettings: setChartSettings,
    evidence,
    setEvidence,
  } = chart;
  const layout = resolveLayout(chart.config.layout, selected.id, period);
  const changeLayout = async (next) => {
    const active = next.panes.find((pane) => pane.id === next.activeId);
    const saved = await chart.updateConfig((current) => ({
      ...current,
      layout: next,
      period: active.period,
    }));
    if (saved && active.symbol && active.symbol !== selected.id)
      openContract(active.symbol);
    return saved;
  };
  const searchRef = useRef(null);
  const panels = useWorkspaceLayout();
  const { watchlistOpen: showWatchlist, orderBookOpen: showOrderBook } =
    panels.layout;
  const setShowWatchlist = (watchlistOpen) => panels.change({ watchlistOpen });
  const setShowOrderBook = (orderBookOpen) => panels.change({ orderBookOpen });
  const watchlist = usePanelWidth(
    panels.layout.watchlistWidth,
    (watchlistWidth) => panels.change({ watchlistWidth }),
  );
  const research = usePanelWidth(panels.layout.researchWidth, (researchWidth) =>
    panels.change({ researchWidth }),
  );
  const orderBookVisible =
    showOrderBook && (layout.count > 1 || (showWatchlist && !focus));
  const visibleContracts = filterContracts(
    watchlistIds
      .map((id) => dataSource.contracts.find((item) => item.id === id))
      .filter(Boolean),
    query,
    group,
  );
  if (sort) visibleContracts.sort((a, b) => b.change - a.change);
  const stripContracts = dataSource.contracts.slice(0, 6);
  useQuoteSubscription(dataSource, [
    selected.id,
    ...visibleContracts.slice(0, 128).map((contract) => contract.id),
    ...stripContracts.map((contract) => contract.id),
    ...layout.panes
      .map((pane) => pane.symbol)
      .filter((id) =>
        dataSource.contracts.some((contract) => contract.id === id),
      ),
  ]);
  const onKey = useEffectEvent((event) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "k" &&
      !favoritesOpen
    ) {
      event.preventDefault();
      setFocus(false);
      void setShowWatchlist(true).then(() =>
        requestAnimationFrame(() => searchRef.current?.focus()),
      );
    }
    if (event.key === "Escape" && !favoritesOpen) setFocus(false);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <main
      className="market-page"
      style={{
        "--watchlist-width": `min(${watchlist.width}px, 24%)`,
        "--research-width": `min(${research.width}px, 35%)`,
      }}
    >
      <h1 className="visually-hidden">合约看盘</h1>
      <section className="market-page-toolbar" aria-label="看盘布局">
        <button className="detail-back" onClick={back}>
          <Icon name="back" size={13} />
          返回市场总览
        </button>
        <div className="heading-actions">
          {layout.count === 1 && (
            <button
              className={`button secondary ${showWatchlist && !focus ? "selected" : ""}`}
              aria-pressed={showWatchlist && !focus}
              disabled={panels.disabled}
              onClick={() => {
                setShowWatchlist(focus || !showWatchlist);
                setFocus(false);
              }}
            >
              <Icon name="panel" size={16} />
              自选
            </button>
          )}
          <LayoutTools layout={layout} change={changeLayout} />
          <button
            className="button secondary"
            onClick={openTrading}
            disabled={expired}
            title={expired ? "合约已到期，仅可查看历史数据" : undefined}
          >
            <Icon name="trade" size={16} />
            交易此合约
          </button>
          <span className="snapshot">
            <Icon name="clock" size={14} />
            {statusTime(resource.packet?.updatedAt)}
          </span>
          <button
            className={`button secondary agent-toggle ${showAgent ? "selected" : ""}`}
            aria-pressed={showAgent}
            onClick={() => {
              setShowAgent(!showAgent);
              setFocus(false);
            }}
          >
            <Icon name="panel" size={16} />
            研究面板
          </button>
          <button className="button primary" onClick={openFavorites}>
            <Icon name="plus" size={16} />
            添加自选
          </button>
          <button
            className={`button secondary ${orderBookVisible ? "selected" : ""}`}
            aria-pressed={orderBookVisible}
            disabled={panels.disabled}
            onClick={() => {
              panels.change({
                orderBookOpen: !orderBookVisible,
                ...(!orderBookVisible ? { watchlistOpen: true } : {}),
              });
              setFocus(false);
            }}
          >
            <Icon name="layers" size={16} />
            盘口
          </button>
        </div>
      </section>

      <DataState
        resource={resource}
        title="行情数据"
        sessionNotice="footer"
        configure={configureConnection}
      >
        <MarketStrip
          contracts={stripContracts}
          selectedId={selected.id}
          openContract={openContract}
        />

        {layout.count > 1 ? (
          <section
            className={`market-multi-workspace ${showAgent || showOrderBook ? "with-research" : ""}`}
            aria-label="多图分析工作区"
          >
            <div className="market-multi-main">
              <MultiChartWorkspace
                layout={layout}
                change={changeLayout}
                dataSource={dataSource}
                chart={chart}
                openResearch={openResearch}
                openRangeResearch={openRangeResearch}
              />
              <ContractDetails
                contract={selected}
                openContract={openContract}
              />
            </div>
            {(showAgent || showOrderBook) && (
              <>
                <PanelResizeHandle
                  label="调整研究面板宽度"
                  value={research.width}
                  min={panelLimits.researchWidth[0]}
                  max={panelLimits.researchWidth[1]}
                  reverse
                  disabled={panels.disabled}
                  {...research}
                />
                <aside
                  className="market-multi-assistant"
                  aria-label="看盘研究面板"
                >
                  {showAgent && researchPanel}
                  {showOrderBook && (
                    <OrderBook
                      contract={selected}
                      openContract={openContract}
                      close={() => setShowOrderBook(false)}
                    />
                  )}
                </aside>
              </>
            )}
          </section>
        ) : (
          <section
            className={`workspace detail-workspace ${focus ? "focus-mode" : ""} ${showAgent && !focus ? "with-research" : ""} ${!showWatchlist ? "without-watchlist" : ""}`}
            aria-label="行情分析工作区"
          >
            {!focus && showWatchlist && (
              <>
                <aside className="market-left-sidebar" aria-label="自选与盘口">
                  <Watchlist
                    favorites={favorites}
                    visibleContracts={visibleContracts}
                    selectedId={selected.id}
                    openFavorites={openFavorites}
                    searchRef={searchRef}
                    query={query}
                    setQuery={setQuery}
                    group={group}
                    setGroup={setGroup}
                    groups={dataSource.groups}
                    sort={sort}
                    setSort={setSort}
                    openContract={openContract}
                    openResearch={openResearch}
                  />
                  {showOrderBook && (
                    <OrderBook
                      contract={selected}
                      openContract={openContract}
                      close={() => setShowOrderBook(false)}
                    />
                  )}
                </aside>
                <PanelResizeHandle
                  label="调整自选栏宽度"
                  value={watchlist.width}
                  min={panelLimits.watchlistWidth[0]}
                  max={panelLimits.watchlistWidth[1]}
                  disabled={panels.disabled}
                  {...watchlist}
                />
              </>
            )}

            <div className="market-main">
              <section className="chart-panel panel">
                <InstrumentSummary
                  alertAction={alertAction(selected)}
                  contract={selected}
                  isFavorite={favorites.includes(selected.id)}
                  onToggleFavorite={() => toggleFavorite(selected.id)}
                  focus={focus}
                  onToggleFocus={() => setFocus(!focus)}
                  onAnalyze={() => openResearch(selected)}
                />
                <ChartAnalysis
                  fitHeight
                  key={`${selected.id}:${period}`}
                  dataSource={dataSource}
                  contract={selected}
                  period={period}
                  setPeriod={setPeriod}
                  settings={chartSettings}
                  setSettings={setChartSettings}
                  evidence={
                    evidence?.contractId === selected.id &&
                    evidence.period === period
                      ? evidence
                      : null
                  }
                  clearEvidence={() => setEvidence(null)}
                  askRange={(startTime, endTime, question, samples) =>
                    openRangeResearch(
                      selected,
                      period,
                      startTime,
                      endTime,
                      question,
                      "market",
                      samples,
                    )
                  }
                />
              </section>

              <ContractDetails
                contract={selected}
                openContract={openContract}
              />
            </div>
            {!focus && showAgent && (
              <>
                <PanelResizeHandle
                  label="调整研究面板宽度"
                  value={research.width}
                  min={panelLimits.researchWidth[0]}
                  max={panelLimits.researchWidth[1]}
                  reverse
                  disabled={panels.disabled}
                  {...research}
                />
                <aside className="detail-sidebar">{researchPanel}</aside>
              </>
            )}
          </section>
        )}
      </DataState>
    </main>
  );
}
