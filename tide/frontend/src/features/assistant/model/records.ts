import type {
  ResearchContext,
  ResearchReport,
  ResearchSourceInfo,
} from "./research";
import type { ConversationDraft } from "./types";
import { conversationTitle } from "./workspace";
import type { SkillSnapshot } from "./skillDetails";

export interface ResearchRecord {
  selectedSkills?: SkillSnapshot[];
  id: string;
  sourceConversationId: string;
  reportId: string;
  title: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  generatedAt: string;
  source: ResearchSourceInfo;
  context: ResearchContext;
  report: ResearchReport;
}
export function captureResearchRecord(
  conversation: ConversationDraft,
  id: string = crypto.randomUUID(),
  now = new Date().toISOString(),
): ResearchRecord {
  const research = conversation.research;
  if (!research?.report || !research.reportId || !research.generatedAt)
    throw new Error("请先生成研究结果。");
  return structuredClone({
    id,
    sourceConversationId: conversation.id,
    reportId: research.reportId,
    title: conversationTitle(conversation),
    notes: "",
    createdAt: now,
    updatedAt: now,
    generatedAt: research.generatedAt,
    source: research.source,
    context: research.context,
    report: research.report,
    selectedSkills: research.selectedSkills || [],
  });
}
export interface RecordFilter {
  query: string;
  symbol: string;
  startDate: string;
  endDate: string;
}
export function filterResearchRecords(
  records: ResearchRecord[],
  filters: RecordFilter,
) {
  const { query, symbol, startDate, endDate } = filters;
  const keyword = query.trim().toLowerCase();
  const start = startDate
    ? Date.parse(`${startDate}T00:00:00+08:00`)
    : -Infinity;
  const end = endDate ? Date.parse(`${endDate}T23:59:59.999+08:00`) : Infinity;
  return records
    .filter(
      (item) =>
        (!symbol || item.context.contract.id === symbol) &&
        Date.parse(item.createdAt) >= start &&
        Date.parse(item.createdAt) <= end &&
        [
          item.title,
          item.notes,
          item.context.contract.name,
          item.context.contract.code,
          item.report.summary,
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
