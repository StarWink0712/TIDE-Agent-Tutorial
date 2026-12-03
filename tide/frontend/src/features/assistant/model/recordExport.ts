import type { ConversationDraft } from "./types";
import type {
  ResearchContext,
  ResearchReport,
  ResearchSourceInfo,
} from "./research";
import type { ResearchRecord } from "./records";
import { conversationTitle } from "./workspace";
import { marketTime } from "../../../shared/lib/formatTime";
import type { SkillSnapshot } from "./skillDetails";
import type { AgentTask } from "./tasks";
import { redactJson } from "../../settings/model/mcpCalls";

function exportSelectedSkills(skills: SkillSnapshot[] = []) {
  return skills.map(({ id, name, identifier, revision, version, commit }) => ({
    id,
    name,
    identifier,
    revision,
    version,
    commit,
  }));
}
function skillsMarkdown(skills: SkillSnapshot[]) {
  return skills.length
    ? [
        "### 生成时选择的 Skill（未执行）",
        ...skills.map(
          (skill) =>
            `- ${inline(skill.name)}：${inline(skill.version)}，修订 ${skill.revision}${skill.commit ? `，提交 ${inline(skill.commit)}` : ""}`,
        ),
      ].join("\n")
    : "";
}

function exportContext(context: ResearchContext) {
  const { contract } = context;
  return {
    contract: {
      id: contract.id,
      name: contract.name,
      code: contract.code,
      exchange: contract.exchange,
      kind: contract.kind,
      unit: contract.unit,
    },
    period: context.period,
    sampleCount: context.candles.length,
    range: {
      startTime: context.candles[0]?.time ?? null,
      endTime: context.candles.at(-1)?.time ?? null,
    },
    selection: context.selection
      ? {
          startTime: context.selection.startTime,
          endTime: context.selection.endTime,
        }
      : null,
    candles: context.candles.map(
      ({ time, open, high, low, close, volume, openInterest }) => ({
        time,
        open,
        high,
        low,
        close,
        volume,
        openInterest,
      }),
    ),
  };
}
function exportReport(report: ResearchReport) {
  return {
    summary: report.summary,
    metrics: report.metrics.map(({ label, value }) => ({ label, value })),
    evidence: report.evidence.map(
      ({ id, title, detail, startTime, endTime }) => ({
        id,
        title,
        detail,
        startTime,
        endTime,
      }),
    ),
    missing: report.missing,
  };
}
function exportSource(source: ResearchSourceInfo) {
  return { id: source.id, label: source.label, isSample: source.isSample };
}
export type ExportTarget =
  | { kind: "record"; record: ResearchRecord }
  | {
      kind: "conversations";
      conversations: ConversationDraft[];
      tasks?: AgentTask[];
    };
export function buildRecordExport(
  target: ExportTarget,
  includeBody: boolean,
  now = new Date().toISOString(),
) {
  const header = {
    schemaVersion: 1,
    exportedAt: now,
    timeZone: "Asia/Shanghai",
  };
  if (target.kind === "record") {
    const record = target.record;
    return {
      ...header,
      kind: "research-record",
      includesConversationBody: false,
      records: [
        {
          id: record.id,
          title: record.title,
          notes: record.notes,
          sourceConversationId: record.sourceConversationId,
          reportId: record.reportId,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          generatedAt: record.generatedAt,
          source: exportSource(record.source),
          context: exportContext(record.context),
          report: exportReport(record.report),
          selectedSkills: exportSelectedSkills(record.selectedSkills),
        },
      ],
    };
  }
  if (!target.conversations.length) throw new Error("请选择要导出的对话。");
  return {
    ...header,
    kind: "conversations",
    includesConversationBody: includeBody,
    conversations: target.conversations.map((item) => ({
      id: item.id,
      title:
        item.title ||
        (includeBody || item.research ? conversationTitle(item) : "新对话"),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      archived: item.archived,
      skillIds: [...item.skillIds],
      tasks: (target.tasks || [])
        .filter((task) => task.conversationId === item.id)
        .map((task) => ({
          id: task.id,
          retryOf: task.retryOf,
          status: task.status,
          createdAt: task.createdAt,
          endedAt: task.endedAt,
          context: task.snapshot.context
            ? exportContext(task.snapshot.context)
            : null,
          model: {
            providerId: task.snapshot.model.providerId,
            providerName: task.snapshot.model.providerName,
            modelId: task.snapshot.model.modelId,
            revision: task.snapshot.model.revision,
          },
          source: exportSource(task.snapshot.source),
          selectedSkills: exportSelectedSkills(task.snapshot.skills),
          body: task.body,
          error: task.error,
          references: task.references.map(
            ({ id, title, startTime, endTime }) => ({
              id,
              title,
              startTime,
              endTime,
            }),
          ),
          artifacts: task.artifacts.map(({ id, title, content, format }) => ({
            id,
            title,
            content,
            format,
          })),
          calls: task.calls.map((call) => ({
            id: call.id,
            service: call.tool.serviceName,
            tool: call.tool.name,
            version: call.tool.version,
            status: call.status,
            input: redactJson(call.input, []),
            output: redactJson(call.output, []),
            durationMs: call.durationMs,
            error: call.error,
          })),
          ...(includeBody ? { question: task.snapshot.question } : {}),
        })),
      research: item.research
        ? {
            reportId: item.research.reportId,
            generatedAt: item.research.generatedAt,
            source: exportSource(item.research.source),
            selectedSkills: exportSelectedSkills(item.research.selectedSkills),
            context: exportContext(item.research.context),
            report: item.research.report
              ? exportReport(item.research.report)
              : null,
          }
        : null,
      ...(includeBody
        ? {
            body: {
              unsentDraft: item.draft,
              followUps: (item.research?.followUps || []).map(
                ({ id, question, answer }) => ({ id, question, answer }),
              ),
            },
          }
        : {}),
    })),
  };
}

const inline = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\\`*_{}[\]()#+.!|~-]/g, "\\$&")
    .replace(/[\r\n]+/g, " ");
// Fenced text keeps user content and external report text inert in Markdown viewers.
const block = (text: string) => {
  const longest = Math.max(
    2,
    ...(text.match(/`+/g) || []).map((run) => run.length),
  );
  const fence = "`".repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
};
function reportMarkdown(
  context: ReturnType<typeof exportContext>,
  report: ReturnType<typeof exportReport> | null,
  source: ResearchSourceInfo,
  generatedAt: string | null,
) {
  const { startTime, endTime } = context.range;
  return [
    `合约：${inline(context.contract.name)} ${inline(context.contract.code)} (${inline(context.contract.id)})`,
    `周期：${inline(context.period)}；样本：${context.sampleCount} 根`,
    `数据范围：${startTime === null || endTime === null ? "无样本" : `${marketTime(startTime)} 至 ${marketTime(endTime)}`}（北京时间）`,
    `数据来源：${inline(source.label)}；${source.isSample ? "样例数据" : "非样例数据"}`,
    `生成时间：${generatedAt ? marketTime(Date.parse(generatedAt)) : "尚未生成"}`,
    ...(report
      ? [
          "### 量价统计",
          block(report.summary),
          ...report.metrics.map(
            (metric) => `- ${inline(metric.label)}：${inline(metric.value)}`,
          ),
          "### 数据依据",
          ...report.evidence.flatMap((item) => [
            `#### ${inline(item.title)}`,
            `${marketTime(item.startTime)} 至 ${marketTime(item.endTime)}`,
            block(item.detail),
          ]),
          "### 缺失信息",
          block(report.missing),
        ]
      : []),
  ].join("\n\n");
}
export function serializeRecordExport(
  document: ReturnType<typeof buildRecordExport>,
  format: "json" | "md",
) {
  if (format === "json") return JSON.stringify(document, null, 2);
  const header = `# TIDE 研究导出\n\n导出时间：${marketTime(Date.parse(document.exportedAt))}（北京时间）\n\n包含对话正文：${document.includesConversationBody ? "是（问题、追问与未发送草稿）" : "否"}`;
  if ("records" in document)
    return [
      header,
      ...document.records.flatMap((record) => [
        `## ${inline(record.title)}`,
        `收藏时间：${marketTime(Date.parse(record.createdAt))}`,
        `来源对话 ID：${inline(record.sourceConversationId)}`,
        reportMarkdown(
          record.context,
          record.report,
          record.source,
          record.generatedAt,
        ),
        "### 用户备注",
        block(record.notes || "无"),
        skillsMarkdown(record.selectedSkills),
      ]),
    ].join("\n\n");
  return [
    header,
    ...document.conversations.flatMap((item) => [
      `## ${inline(item.title)}`,
      `对话 ID：${inline(item.id)}`,
      `创建：${marketTime(Date.parse(item.createdAt))}；更新：${marketTime(Date.parse(item.updatedAt))}；${item.archived ? "已归档" : "未归档"}`,
      ...(item.research
        ? [
            reportMarkdown(
              item.research.context,
              item.research.report,
              item.research.source,
              item.research.generatedAt,
            ),
            skillsMarkdown(item.research.selectedSkills),
          ]
        : []),
      ...(item.body
        ? [
            "### 未发送草稿",
            block(item.body.unsentDraft || "无"),
            ...item.body.followUps.flatMap((reply) => [
              "### 追问",
              block(reply.question),
              "指标说明",
              block(reply.answer),
            ]),
          ]
        : []),
      ...item.tasks.flatMap((task) => [
        `### 任务 ${inline(task.id)}`,
        `状态：${task.status}；模型：${inline(task.model.providerName)} / ${inline(task.model.modelId)}；来源：${inline(task.source.label)}${task.source.isSample ? "（任务样例）" : ""}`,
        ...(task.retryOf ? [`重试来源：${inline(task.retryOf)}`] : []),
        ...(task.question ? ["问题", block(task.question)] : []),
        block(task.body || "没有返回正文"),
        block(
          JSON.stringify(
            {
              context: task.context,
              selectedSkills: task.selectedSkills,
              references: task.references,
              calls: task.calls,
            },
            null,
            2,
          ),
        ),
        ...task.artifacts.flatMap((artifact) => [
          inline(artifact.title),
          block(artifact.content),
        ]),
      ]),
    ]),
  ].join("\n\n");
}
