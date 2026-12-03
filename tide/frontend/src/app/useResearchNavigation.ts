import { useNavigate } from "react-router-dom";
import { useMarketData } from "../features/market/api/MarketDataContext";
import type { Candle, MarketContract } from "../features/market/api/types";
import { useMarketWorkspace } from "../features/market/model/MarketWorkspaceContext";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useChartSettings } from "../features/charts/model/ChartSettingsContext";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import {
  captureResearchContext,
  type ResearchContext,
  type ResearchEvidence,
} from "../features/assistant/model/research";

export default function useResearchNavigation() {
  const data = useMarketData();
  const agent = useAgentWorkspace();
  const chart = useChartSettings();
  const { setShowAgent } = usePreferences();
  const { setFocus } = useMarketWorkspace();
  const navigate = useNavigate();
  const showContract = (id: string) => {
    setShowAgent(true);
    setFocus(false);
    navigate(`/market/${encodeURIComponent(id)}`);
  };
  const openResearch = (
    contract: MarketContract,
    period = chart.period,
    sampleCount = 20,
    destination: "market" | "current" = "market",
    samples?: Candle[],
  ) => {
    agent.prepareResearch(
      captureResearchContext(
        contract,
        period,
        samples ?? data.getCandles(contract, period),
        sampleCount,
      ),
      "",
      samples === undefined,
    );
    if (destination === "market") showContract(contract.id);
  };
  const changeScope = (
    id: string,
    context: ResearchContext,
    period: string,
    sampleCount: number,
  ) => {
    agent.changeResearchScope(
      id,
      captureResearchContext(
        context.contract,
        period,
        data.getCandles(context.contract, period),
        sampleCount,
      ),
      true,
    );
  };
  const openRangeResearch = (
    contract: MarketContract,
    period: string,
    startTime: number,
    endTime: number,
    question = "",
    destination: "market" | "assistant" = "market",
    samples?: Candle[],
  ) => {
    const candles = (samples ?? data.getCandles(contract, period)).filter(
      (candle) => candle.time >= startTime && candle.time <= endTime,
    );
    const context = captureResearchContext(contract, period, candles, 0);
    agent.prepareResearch(
      { ...context, selection: { startTime, endTime } },
      question,
      samples === undefined,
    );
    chart.setPeriod(period);
    chart.setEvidence({
      id: crypto.randomUUID(),
      contractId: contract.id,
      period,
      startTime,
      endTime,
      title: "选定研究区间",
    });
    if (destination === "assistant") navigate("/assistant");
    else showContract(contract.id);
  };
  const locateEvidence = (
    context: ResearchContext,
    evidence: ResearchEvidence,
  ) => {
    chart.setPeriod(context.period);
    chart.setEvidence({
      ...evidence,
      id: crypto.randomUUID(),
      contractId: context.contract.id,
      period: context.period,
    });
    if (evidence.id === "participation") {
      chart.setSettings((current) => ({
        ...current,
        enabled: { ...current.enabled, volume: true, openInterest: true },
      }));
    }
    showContract(context.contract.id);
  };
  return { openResearch, openRangeResearch, changeScope, locateEvidence };
}
