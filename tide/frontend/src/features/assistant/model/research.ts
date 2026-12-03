import type { Candle, MarketContract } from "../../market/api/types";
import { summarizeCandles } from "../../market/model/seriesAnalysis";
import type { SkillSnapshot } from "./skillDetails";

export interface ResearchContext {
  contract: MarketContract;
  period: string;
  sampleCount: number;
  candles: Candle[];
  selection?: { startTime: number; endTime: number };
}

export interface ResearchEvidence {
  id: string;
  title: string;
  detail: string;
  startTime: number;
  endTime: number;
}

export interface ResearchReport {
  summary: string;
  metrics: { label: string; value: string }[];
  evidence: ResearchEvidence[];
  missing: string;
}

export type ResearchQuestion = "calculation" | "participation" | "missing";
export const researchQuestions: { id: ResearchQuestion; label: string }[] = [
  { id: "calculation", label: "涨跌幅是怎么算的？" },
  { id: "participation", label: "成交和持仓怎么看？" },
  { id: "missing", label: "还缺哪些信息？" },
];

export interface ResearchSession {
  loading?: boolean;
  loadError?: string;
  selectedSkills?: SkillSnapshot[];
  context: ResearchContext;
  report: ResearchReport | null;
  reportId: string | null;
  generatedAt: string | null;
  source: ResearchSourceInfo;
  followUps: { id: string; question: string; answer: string }[];
}
export interface ResearchSourceInfo {
  id: string;
  label: string;
  isSample: boolean;
}

export interface ResearchSource {
  info: ResearchSourceInfo;
  analyze(context: ResearchContext): ResearchReport;
  followUp(context: ResearchContext, question: ResearchQuestion): string;
}

export function captureResearchContext(
  contract: MarketContract,
  period: string,
  candles: Candle[],
  sampleCount = 20,
): ResearchContext {
  return {
    contract: { ...contract },
    period,
    sampleCount,
    candles: (sampleCount === 0 ? candles : candles.slice(-sampleCount)).map(
      (candle) => ({ ...candle }),
    ),
  };
}

export { marketTime as researchTime } from "../../../shared/lib/formatTime";

export function summarizeResearch(context: ResearchContext) {
  return summarizeCandles(context.candles);
}
