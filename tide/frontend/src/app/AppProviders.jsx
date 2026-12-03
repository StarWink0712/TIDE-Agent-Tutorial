import { MarketDataProvider } from "../features/market/api/MarketDataContext";
import { MarketWorkspaceProvider } from "../features/market/model/MarketWorkspaceContext";
import { ChartSettingsProvider } from "../features/charts/model/ChartSettingsContext";
import { PreferencesProvider } from "../features/settings/model/PreferencesContext";
import { AgentWorkspaceProvider } from "../features/assistant/model/AgentWorkspaceContext";
import { mockMarketData } from "../mocks/marketDataSource";
import { mockResearchSource } from "../mocks/researchSource";
import { TradingProvider } from "../features/trading/model/TradingContext";
import { mockTradingPreview } from "../mocks/trading";
import { LocalConfigProvider } from "../shared/lib/LocalConfig";
import {
  parseWorkspaceConfig,
  readBrowserWorkspace,
  workspaceDefaults,
} from "./workspaceConfig";
import ServiceConnections from "./ServiceConnections";
import { useMemo, useState } from "react";
import {
  CandleLoaderContext,
  CandleStreamContext,
} from "../features/charts/model/CandleResource";
import { mockMarketUpdatedAt } from "../mocks/connectionScenarios";
import AlertsWorkspace from "./AlertsWorkspace";
import { HistoryLoaderContext } from "../features/charts/model/ChartHistory";
import { HistoryRangeContext } from "../features/charts/model/HistoryRange";
import { mockChartHistory } from "../mocks/chartHistory";
import { McpToolsProvider } from "../features/settings/model/McpToolsContext";
import AssistantToolSelection from "./AssistantToolSelection";
import AgentTaskWorkspace from "./AgentTaskWorkspace";
import { createTaskPreview } from "../mocks/agentTasks";
import TaskPreviewSetup from "./TaskPreviewSetup";
import { FuturesDataContext } from "../features/market/api/FuturesDataContext";
import { mockFuturesData } from "../mocks/futuresData";
import { ReviewProvider } from "../features/trading/model/ReviewContext";
import { mockReviewSource } from "../mocks/tradingHistory";
import TradingNotifications from "./TradingNotifications";
import { DataServiceProvider } from "../features/settings/model/DataServiceContext";
import MarketConnectionBridge from "./MarketConnectionBridge";
import { AnalysisLoaderContext } from "../features/market/api/AnalysisContext";
import { TickStreamContext } from "../features/market/api/TickResource";
export default function AppProviders({
  children,
  marketData = mockMarketData,
  researchSource = mockResearchSource,
  connectionProbe,
  autoCheckBusiness = false,
  dataServiceAdapter,
  workspaceAdapter,
  tradingPreview = mockTradingPreview,
  marketInitial,
  marketLoader,
  marketLive,
  futuresSource = marketData === mockMarketData &&
  !marketLoader &&
  marketInitial === undefined
    ? mockFuturesData
    : null,
  candleLoader,
  analysisLoader,
  candleStreams,
  tickStreams,
  historyRangeLoader,
  historyLoader = !candleLoader &&
  !marketLoader &&
  marketInitial === undefined &&
  marketData === mockMarketData
    ? mockChartHistory
    : undefined,
  accountLoader,
  tradingSampleSource,
  reviewSource = !accountLoader && tradingPreview === mockTradingPreview
    ? mockReviewSource
    : undefined,
  alertSource,
  notifications,
  skillImportAdapter,
  mcpDirectoryLoader,
  mcpCallRecords,
  taskNavigation,
  taskAdapter,
  modelAdapter,
  taskPreview = false,
}) {
  const [preview] = useState(() =>
    import.meta.env.DEV && taskPreview ? createTaskPreview() : null,
  );
  const initial = useMemo(
    () =>
      marketInitial === undefined
        ? {
            data: marketData,
            updatedAt:
              marketData === mockMarketData ? mockMarketUpdatedAt : null,
          }
        : marketInitial,
    [marketInitial, marketData],
  );
  return (
    <DataServiceProvider adapter={dataServiceAdapter}>
      <MarketConnectionBridge source={marketLive} />
      <LocalConfigProvider
        adapter={workspaceAdapter}
        defaults={workspaceDefaults(marketData.initialFavorites)}
        parse={parseWorkspaceConfig}
        readBrowser={() =>
          readBrowserWorkspace(workspaceDefaults(marketData.initialFavorites))
        }
      >
        <MarketDataProvider
          source={marketData}
          initial={initial}
          loader={marketLoader}
          live={marketLive}
        >
          <FuturesDataContext value={futuresSource}>
            <CandleLoaderContext value={candleLoader}>
              <AnalysisLoaderContext value={analysisLoader}>
                <TickStreamContext value={tickStreams}>
                  <MarketWorkspaceProvider>
                    <ChartSettingsProvider>
                      <CandleStreamContext value={candleStreams}>
                        <HistoryLoaderContext value={historyLoader}>
                          <HistoryRangeContext value={historyRangeLoader}>
                            <PreferencesProvider modelAdapter={modelAdapter}>
                              <AgentWorkspaceProvider
                                source={researchSource}
                                candleLoader={candleLoader}
                                skillImportAdapter={skillImportAdapter}
                              >
                                <TradingProvider
                                  preview={tradingPreview}
                                  accountLoader={accountLoader}
                                  sampleSource={tradingSampleSource}
                                >
                                  <ServiceConnections
                                    probe={connectionProbe || preview?.probe}
                                    autoCheckBusiness={autoCheckBusiness}
                                  >
                                    <McpToolsProvider
                                      loader={
                                        mcpDirectoryLoader || preview?.loader
                                      }
                                      callRecords={mcpCallRecords}
                                      taskNavigation={taskNavigation}
                                    >
                                      <AssistantToolSelection />
                                      <AgentTaskWorkspace
                                        adapter={
                                          taskAdapter || preview?.adapter
                                        }
                                      >
                                        {preview && (
                                          <TaskPreviewSetup preview={preview} />
                                        )}
                                        <AlertsWorkspace
                                          source={alertSource}
                                          notifications={notifications}
                                        >
                                          <TradingNotifications />
                                          <ReviewProvider source={reviewSource}>
                                            {children}
                                          </ReviewProvider>
                                        </AlertsWorkspace>
                                      </AgentTaskWorkspace>
                                    </McpToolsProvider>
                                  </ServiceConnections>
                                </TradingProvider>
                              </AgentWorkspaceProvider>
                            </PreferencesProvider>
                          </HistoryRangeContext>
                        </HistoryLoaderContext>
                      </CandleStreamContext>
                    </ChartSettingsProvider>
                  </MarketWorkspaceProvider>
                </TickStreamContext>
              </AnalysisLoaderContext>
            </CandleLoaderContext>
          </FuturesDataContext>
        </MarketDataProvider>
      </LocalConfigProvider>
    </DataServiceProvider>
  );
}
