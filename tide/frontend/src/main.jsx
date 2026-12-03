import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./app/App.jsx";
import "./app/styles.css";
import "./app/local-start.css";
import LocalStartError from "./app/LocalStartError";
import {
  emptyMarketData,
  initializeLocalSession,
} from "./app/localApplication";
import { businessConnectionProbe } from "./features/settings/api/businessConnection";
import { localDataService } from "./features/settings/api/dataService";
import { createLiveMarketSource } from "./features/market/api/liveMarket";
import { createBarStreams } from "./features/charts/api/barStreams";
import { localBarHistory, localCandleLoader } from "./features/charts/api/bars";
import { localHistoryRange } from "./features/charts/api/historyRange";
import { localFuturesData } from "./features/market/api/localFutures";
import { localWorkspace } from "./features/settings/api/workspace";
import { statisticalResearchSource } from "./features/assistant/model/statisticalResearch";
import { localAnalysisLoader } from "./features/market/api/localAnalysis";
import { localAlerts } from "./features/alerts/api/localAlerts";
import { createTickStreams } from "./features/market/api/tickStreams";
import { localModels } from "./features/settings/api/models";
import { localAgent } from "./features/assistant/api/localAgent";

const root = createRoot(document.getElementById("root"));
const local = import.meta.env.PROD || import.meta.env.VITE_TIDE_BACKEND === "1";
const marketLive = local ? createLiveMarketSource() : undefined;
const candleStreams = local ? createBarStreams() : undefined;
const tickStreams = local ? createTickStreams() : undefined;

async function start() {
  try {
    if (local) await initializeLocalSession();
    root.render(
      <React.StrictMode>
        <BrowserRouter>
          <App
            {...(local
              ? {
                  marketData: emptyMarketData,
                  marketInitial: null,
                  marketLive,
                  candleStreams,
                  tickStreams,
                  candleLoader: localCandleLoader,
                  futuresSource: localFuturesData,
                  researchSource: statisticalResearchSource,
                  analysisLoader: localAnalysisLoader,
                  alertSource: localAlerts,
                  historyLoader: localBarHistory,
                  historyRangeLoader: localHistoryRange,
                  tradingPreview: null,
                  connectionProbe: businessConnectionProbe,
                  autoCheckBusiness: true,
                  dataServiceAdapter: localDataService,
                  workspaceAdapter: localWorkspace,
                  modelAdapter: localModels,
                  taskAdapter: localAgent,
                }
              : {})}
          />
        </BrowserRouter>
      </React.StrictMode>,
    );
  } catch (error) {
    root.render(<LocalStartError message={error.message} />);
  }
}

void start();
