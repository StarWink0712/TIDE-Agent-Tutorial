import { lazy, useEffect, useEffectEvent } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  useMarketData,
  useMarketResource,
} from "../features/market/api/MarketDataContext";
import DataState from "../shared/ui/DataState.jsx";
import { useMarketWorkspace } from "../features/market/model/MarketWorkspaceContext";
import { useChartSettings } from "../features/charts/model/ChartSettingsContext";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import ContractResearchPanel from "../features/assistant/components/ContractResearchPanel.jsx";
import Watchboard from "../features/market/components/Watchboard";
import WatchboardEditor from "../features/market/components/WatchboardEditor";
import AssistantMcpTools from "./AssistantMcpTools.jsx";
import useResearchNavigation from "./useResearchNavigation";
import AppShell from "./AppShell.jsx";
import { useTrading } from "../features/trading/model/TradingContext";
import DataConnection from "../features/trading/components/DataConnection.jsx";
import WorkspaceSettings from "./WorkspaceSettings.jsx";
import AssistantConnection from "./AssistantConnection.jsx";
import AlertButton from "../features/alerts/components/AlertButton.jsx";
import {
  addConversation,
  createConversation,
  isSelectableSkill,
  selectConversation,
  updateConversation,
} from "../features/assistant/model/workspace";
import { allResearchTasks } from "../features/market/model/researchTasks";

const MarketOverview = lazy(
  () => import("../features/market/MarketOverview.jsx"),
);
const MarketPage = lazy(() => import("../features/market/MarketPage.jsx"));
const AgentPage = lazy(() => import("../features/assistant/AgentPage.jsx"));
const MarketResearchTools = lazy(
  () => import("../features/market/MarketResearchTools.jsx"),
);
const SettingsPage = lazy(
  () => import("../features/settings/SettingsPage.jsx"),
);
const ToolSettingsPanel = lazy(
  () => import("../features/assistant/components/ToolSettingsPanel"),
);
const TradingPage = lazy(() => import("../features/trading/TradingPage.jsx"));
const TradingChart = lazy(() => import("./TradingChart.jsx"));
const ReviewChart = lazy(() => import("./ReviewChart.jsx"));
const AccountsPage = lazy(() => import("../features/trading/AccountsPage.jsx"));

function useOpenContract() {
  const navigate = useNavigate();
  const { setFocus } = useMarketWorkspace();
  return (symbol) => {
    setFocus(false);
    navigate(`/market/${encodeURIComponent(symbol)}`);
  };
}
function OverviewRoute() {
  const navigate = useNavigate();
  const dataSource = useMarketData();
  const market = useMarketWorkspace();
  const agent = useAgentWorkspace();
  const openContract = useOpenContract();
  const { openResearch, openRangeResearch } = useResearchNavigation();
  return (
    <MarketOverview
      alertAction={(contract) => <AlertButton contract={contract} />}
      dataSource={dataSource}
      configureConnection={() => navigate("/settings?section=data")}
      favorites={market.favorites}
      toggleFavorite={market.toggleFavorite}
      filters={market.filters}
      setFilters={market.setFilters}
      openContract={openContract}
      selectedId={market.lastViewedSymbol}
      manageFavorites={market.openFavorites}
      openResearch={openResearch}
      openRangeResearch={(contract, period, start, end, question, samples) =>
        openRangeResearch(
          contract,
          period,
          start,
          end,
          question,
          "market",
          samples,
        )
      }
      openDigestInAssistant={() => navigate("/assistant?task=digest")}
      openFuturesResearch={() => navigate("/assistant?task=spread")}
      createBoardFromComparison={(symbols) =>
        navigate(
          `/assistant?create=watchboard&symbols=${encodeURIComponent(symbols.join(","))}`,
        )
      }
      askAssistantWithComparison={(contracts) => {
        const labels = contracts
          .map((item) => `${item.name}(${item.id})`)
          .join("、");
        const draft = labels
          ? `对比 ${labels} 的最新走势、涨跌幅和持仓变化，梳理相对强弱和关注点。`
          : "";
        agent.setWorkspace((current) =>
          addConversation(current, {
            ...createConversation(),
            draft,
          }),
        );
        navigate("/assistant");
      }}
    />
  );
}
function MarketRoute() {
  const { symbol } = useParams();
  const data = useMarketData();
  const resource = useMarketResource();
  const { lastViewedSymbol, setLastViewedSymbol } = useMarketWorkspace();
  const preferences = usePreferences();
  const navigate = useNavigate();
  const openContract = useOpenContract();
  const research = useResearchNavigation();
  const chart = useChartSettings();
  const selected = data.contracts.find((item) => item.id === symbol);
  // Remember the URL selection for the sidebar without using it as the page's data source.
  useEffect(() => {
    if (selected) setLastViewedSymbol(selected.id);
  }, [selected, setLastViewedSymbol]);
  if (!resource.packet || !data.contracts.length)
    return (
      <main>
        <h1>合约看盘</h1>
        <DataState
          resource={resource}
          title="行情数据"
          empty={!data.contracts.length}
          configure={() => navigate("/settings?section=data")}
        />
      </main>
    );
  if (!symbol)
    return (
      <Navigate
        to={`/market/${encodeURIComponent(lastViewedSymbol)}`}
        replace
      />
    );
  if (!selected)
    return (
      <main>
        <h1>未找到合约</h1>
        <p>该合约不在当前合约列表中。</p>
        <Link className="button secondary" to="/">
          返回市场总览
        </Link>
      </main>
    );
  return (
    <MarketPage
      alertAction={(contract) => <AlertButton contract={contract} label />}
      selected={selected}
      configureConnection={() => navigate("/settings?section=data")}
      openContract={openContract}
      back={() => navigate("/")}
      openTrading={() =>
        navigate(
          `/trade/${encodeURIComponent(selected.underlyingId || selected.id)}`,
        )
      }
      showAgent={preferences.showAgent}
      setShowAgent={preferences.setShowAgent}
      openResearch={research.openResearch}
      openRangeResearch={research.openRangeResearch}
      researchPanel={
        <ContractResearchPanel
          connectionStatus={<AssistantConnection />}
          {...research}
          contract={selected}
          period={chart.period}
          close={() => preferences.setShowAgent(false)}
          expand={() => navigate("/assistant")}
        />
      }
    />
  );
}
function AgentRoute() {
  const agent = useAgentWorkspace();
  const navigate = useNavigate();
  const research = useResearchNavigation();
  const [params, setParams] = useSearchParams();
  const runId = params.get("run");
  const runConversationId = agent.workspace.tasks.find(
    (task) => task.id === runId,
  )?.conversationId;
  const selectRun = useEffectEvent(() => {
    if (runConversationId)
      agent.setWorkspace((current) =>
        updateConversation(
          selectConversation(current, runConversationId),
          runConversationId,
          { activeTaskId: runId },
        ),
      );
  });
  useEffect(() => {
    selectRun();
  }, [runId, runConversationId]);
  const task = allResearchTasks.some(
    (item) => item.id !== "watchboard" && item.id === params.get("task"),
  )
    ? params.get("task")
    : null;
  const sdkSkill = agent.workspace.skills.find(
    (skill) =>
      skill.identifier === "tqsdk-trading-and-data" && isSelectableSkill(skill),
  );
  const prepareSkillResearch = (draft) => {
    if (!sdkSkill) return;
    agent.setWorkspace((current) =>
      addConversation(current, {
        ...createConversation(),
        draft,
        skillIds: [sdkSkill.id],
      }),
    );
    setParams({});
  };
  const openTask = (value) =>
    setParams(
      value === "watchboard"
        ? { create: "watchboard" }
        : value
          ? { task: value }
          : {},
    );
  return (
    <AgentPage
      contentRenderers={{
        renderBoard: (body, id) => (
          <Watchboard key={id} body={body} contentId={id} />
        ),
        renderBoardEditor: (initial, title, save, close, prefillSymbols) => (
          <WatchboardEditor
            initial={initial}
            prefillSymbols={prefillSymbols}
            title={title}
            save={save}
            close={close}
          />
        ),
      }}
      taskLinkMissing={!!runId && !runConversationId}
      connectionStatus={<AssistantConnection />}
      {...agent}
      {...research}
      openSettings={() => navigate("/settings")}
      toolConnections={
        <AssistantMcpTools manage={() => navigate("/settings?section=mcp")} />
      }
      view={
        ["skills", "records"].includes(params.get("view"))
          ? params.get("view")
          : "chat"
      }
      changeView={(value) => setParams(value === "chat" ? {} : { view: value })}
      researchTask={task}
      openResearchTask={openTask}
      researchTools={
        task && (
          <MarketResearchTools
            task={task}
            skillReady={!!sdkSkill}
            prepareSkillResearch={prepareSkillResearch}
            selectTask={openTask}
            showQuotes={() => navigate("/")}
            openRangeResearch={(
              contract,
              period,
              start,
              end,
              question,
              samples,
            ) =>
              research.openRangeResearch(
                contract,
                period,
                start,
                end,
                question,
                "assistant",
                samples,
              )
            }
          />
        )
      }
    />
  );
}
function SettingsRoute() {
  const preferences = usePreferences();
  const agent = useAgentWorkspace();
  const chart = useChartSettings();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const section = ["mcp", "display", "data", "workspace", "tools"].includes(
    params.get("section"),
  )
    ? params.get("section")
    : "models";
  return (
    <SettingsPage
      taskNavigation={{
        has: (id) => agent.workspace.tasks.some((task) => task.id === id),
        open: (id) => navigate(`/assistant?run=${encodeURIComponent(id)}`),
      }}
      {...preferences}
      dataConnection={<DataConnection />}
      workspaceSettings={<WorkspaceSettings />}
      generalTools={<ToolSettingsPanel />}
      section={section}
      setSection={(value) =>
        setParams(value === "models" ? {} : { section: value })
      }
      resetDisplay={() => {
        preferences.resetDisplay();
        chart.reset();
      }}
      back={() => navigate("/")}
    />
  );
}
function TradingRoute() {
  const { symbol } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const data = useMarketData();
  const resource = useMarketResource();
  const { lastViewedSymbol } = useMarketWorkspace();
  const chart = useChartSettings();
  const research = useResearchNavigation();
  const { activeAccount, preview } = useTrading();
  const contract = data.contracts.find(
    (item) => item.id === (symbol || lastViewedSymbol),
  );
  const openClose = (position) =>
    navigate(
      `/trade/${encodeURIComponent(position.symbol)}?close=${encodeURIComponent(position.id)}`,
    );
  if (!activeAccount)
    return (
      <main className="trading-page">
        <section className="page-heading">
          <h1>交易</h1>
        </section>
        <section className="panel trading-empty-accounts">
          <h2>尚未添加交易账户</h2>
          <Link className="button secondary" to="/accounts">
            管理账户
          </Link>
        </section>
      </main>
    );
  if (!resource.packet || !data.contracts.length)
    return (
      <main>
        <h1>交易</h1>
        <DataState
          resource={resource}
          title="行情数据"
          empty={!data.contracts.length}
          configure={() => navigate("/settings?section=data")}
        />
      </main>
    );
  if (!contract)
    return (
      <main>
        <h1>未找到交易合约</h1>
        <Link to="/" className="button secondary">
          返回市场总览
        </Link>
      </main>
    );
  if (!symbol || contract.kind === "continuous")
    return (
      <Navigate
        to={`/trade/${encodeURIComponent(contract.underlyingId || contract.id)}`}
        replace
      />
    );
  const closePosition =
    activeAccount.mode === "preview"
      ? preview.positions.find(
          (item) =>
            item.id === params.get("close") && item.symbol === contract.id,
        )
      : undefined;
  return (
    <TradingPage
      linkedOrderId={params.get("order")}
      dismissLinkedOrder={() => {
        const next = new URLSearchParams(params);
        next.delete("order");
        setParams(next, { replace: true });
      }}
      contract={contract}
      contracts={data.contracts}
      selectContract={(id) => navigate(`/trade/${encodeURIComponent(id)}`)}
      book={data.getOrderBook(contract)}
      closePosition={closePosition}
      openClose={openClose}
      manageAccounts={() => navigate("/accounts")}
      chart={
        <TradingChart
          key={`${contract.id}:${chart.period}`}
          contract={contract}
          dataSource={data}
          period={chart.period}
          setPeriod={chart.setPeriod}
          settings={chart.settings}
          setSettings={chart.setSettings}
          evidence={
            chart.evidence?.contractId === contract.id &&
            chart.evidence.period === chart.period
              ? chart.evidence
              : null
          }
          clearEvidence={() => chart.setEvidence(null)}
          askRange={(start, end, question, samples) =>
            research.openRangeResearch(
              contract,
              chart.period,
              start,
              end,
              question,
              "assistant",
              samples,
            )
          }
        />
      }
      researchPanel={(close) => (
        <ContractResearchPanel
          connectionStatus={<AssistantConnection />}
          {...research}
          openResearch={(selected, period = chart.period, count = 20) =>
            research.openResearch(selected, period, count, "current")
          }
          contract={contract}
          period={chart.period}
          close={close}
          expand={() => navigate("/assistant")}
        />
      )}
    />
  );
}
function AccountsRoute() {
  const navigate = useNavigate();
  return (
    <AccountsPage
      renderReviewChart={(trade, candles) => (
        <ReviewChart trade={trade} candles={candles} />
      )}
      openTrading={() => navigate("/trade")}
      openDataSettings={() => navigate("/settings?section=data")}
      openClose={(position) =>
        navigate(
          `/trade/${encodeURIComponent(position.symbol)}?close=${encodeURIComponent(position.id)}`,
        )
      }
    />
  );
}
export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewRoute />} />
        <Route path="market/:symbol?" element={<MarketRoute />} />
        <Route path="trade/:symbol?" element={<TradingRoute />} />
        <Route path="accounts" element={<AccountsRoute />} />
        <Route path="assistant" element={<AgentRoute />} />
        <Route path="settings" element={<SettingsRoute />} />
        <Route
          path="*"
          element={
            <main>
              <h1>页面未找到</h1>
              <Link className="button secondary" to="/">
                返回工作台
              </Link>
            </main>
          }
        />
      </Route>
    </Routes>
  );
}
