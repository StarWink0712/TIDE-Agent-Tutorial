import { expect, it } from "vitest";
import {
  createConversation,
  createAgentWorkspace,
  addConversation,
  updateConversation,
  deleteConversation,
  activeConversation,
  selectConversation,
  filterConversations,
  conversationTitle,
} from "./workspace";
import { captureResearchRecord, filterResearchRecords } from "./records";
import { captureResearchContext } from "./research";
import { mockMarketData } from "../../../mocks/marketDataSource";
import { mockResearchSource } from "../../../mocks/researchSource";
import { buildRecordExport, serializeRecordExport } from "./recordExport";
import type { ConversationDraft } from "./types";

function researchConversation(): ConversationDraft {
  const contract = mockMarketData.contracts[0];
  const context = captureResearchContext(
    contract,
    "日K",
    mockMarketData.getCandles(contract, "日K"),
    20,
  );
  return {
    ...createConversation("research", "2026-12-01T02:00:00.000Z"),
    draft: "user-body-secret",
    skillIds: ["skill-one"],
    research: {
      context,
      reportId: "report-one",
      report: mockResearchSource.analyze(context),
      generatedAt: "2026-12-01T02:01:00.000Z",
      source: mockResearchSource.info,
      followUps: [
        { id: "reply", question: "question-secret", answer: "answer-secret" },
      ],
    },
  };
}

it("keeps explicit titles independent from drafts and searches questions without changing content", () => {
  const initial = createAgentWorkspace();
  const original = researchConversation();
  const workspace = updateConversation(
    addConversation(initial, original),
    original.id,
    { title: "铜观察" },
  );
  expect(conversationTitle(activeConversation(workspace))).toBe("铜观察");
  expect(activeConversation(workspace).research).toEqual(original.research);
  expect(
    filterConversations(workspace.conversations, "question-secret", false).map(
      (item) => item.id,
    ),
  ).toEqual([original.id]);
  const archived = updateConversation(workspace, original.id, {
    archived: true,
  });
  expect(filterConversations(archived.conversations, "铜观察", false)).toEqual(
    [],
  );
  expect(
    filterConversations(archived.conversations, "铜观察", true)[0].skillIds,
  ).toEqual(["skill-one"]);
  const restored = updateConversation(archived, original.id, {
    archived: false,
  });
  expect(activeConversation(restored).draft).toBe(original.draft);
});

it("selects a valid conversation after deletion and creates a clean draft when the last one is removed", () => {
  const research = researchConversation();
  const initial = createAgentWorkspace();
  let workspace = addConversation(initial, research);
  workspace = {
    ...workspace,
    records: [
      captureResearchRecord(research, "record", "2026-12-01T03:00:00Z"),
    ],
  };
  workspace = deleteConversation(workspace, research.id);
  expect(activeConversation(workspace).id).toBe(initial.activeConversationId);
  expect(workspace.records).toHaveLength(1);
  expect(() => selectConversation(workspace, research.id)).toThrow("已删除");
  workspace = deleteConversation(workspace, workspace.activeConversationId);
  expect(workspace.conversations).toHaveLength(1);
  expect(activeConversation(workspace)).toMatchObject({
    draft: "",
    title: "",
    archived: false,
    skillIds: [],
  });
  expect(activeConversation(workspace).research).toBeUndefined();
  expect(workspace.records).toHaveLength(1);
});

it("captures independent context and report snapshots and filters by Beijing collection date", () => {
  const conversation = researchConversation();
  const record = captureResearchRecord(
    conversation,
    "r1",
    "2026-11-30T16:00:00.000Z",
  );
  expect(record.context).not.toBe(conversation.research?.context);
  expect(record.report).not.toBe(conversation.research?.report);
  if (!conversation.research?.report) throw new Error("fixture has no report");
  conversation.research.context.candles[0].close = -1;
  conversation.research.report.summary = "replaced";
  expect(record.context.candles[0].close).not.toBe(-1);
  expect(record.report.summary).not.toBe("replaced");
  const filters = {
    query: "",
    symbol: record.context.contract.id,
    startDate: "2026-12-01",
    endDate: "2026-12-01",
  };
  expect(filterResearchRecords([record], filters)).toEqual([record]);
  expect(
    filterResearchRecords([record], { ...filters, endDate: "2026-11-30" }),
  ).toEqual([]);
  expect(
    filterResearchRecords([{ ...record, notes: "观察成交" }], {
      ...filters,
      query: "成交",
    }),
  ).toHaveLength(1);
  expect(
    filterResearchRecords([record], { ...filters, symbol: "unknown" }),
  ).toEqual([]);
});

it("exports only allowed fields and omits draft bodies, follow-ups and derived draft titles unless selected", () => {
  const conversation = researchConversation();
  Object.assign(conversation, {
    password: "hidden-password",
    account: { token: "hidden-token" },
  });
  Object.assign(conversation.research?.context.contract || {}, {
    authCode: "hidden-auth",
  });
  Object.assign(conversation.research?.report || {}, { apiKey: "hidden-key" });
  const target = {
    kind: "conversations",
    conversations: [
      conversation,
      { ...createConversation("draft"), draft: "draft-only-secret" },
    ],
  } satisfies Parameters<typeof buildRecordExport>[0];
  const excluded = serializeRecordExport(
    buildRecordExport(target, false),
    "json",
  );
  for (const secret of [
    "hidden-password",
    "hidden-token",
    "hidden-auth",
    "hidden-key",
    "user-body-secret",
    "question-secret",
    "answer-secret",
    "draft-only-secret",
  ])
    expect(excluded).not.toContain(secret);
  const included = serializeRecordExport(
    buildRecordExport(target, true),
    "json",
  );
  expect(included).toContain("draft-only-secret");
  expect(included).toContain("question-secret");
  expect(included).not.toContain("hidden-password");
  expect(included).toContain('"isSample": true');
});

it("keeps arbitrary text inert in Markdown while including source, data range, time and notes", () => {
  const record = captureResearchRecord(
    researchConversation(),
    "saved-research",
    "2026-12-01T02:30:00.000Z",
  );
  record.title = '<img src=x onerror="alert(1)"> [link](javascript:evil)';
  record.notes = "```\n<script>alert(1)</script>\n[link](javascript:evil)\n```";
  const exported = buildRecordExport(
    { kind: "record", record },
    false,
    "2026-12-01T03:00:00.000Z",
  );
  const md = serializeRecordExport(exported, "md");
  expect(md).toContain("&lt;img");
  expect(md).toContain("````text\n```\n<script>");
  expect(md).toContain("包含对话正文：否");
  expect(md).toContain("样例数据");
  expect(md).toContain("数据范围：");
  expect(md).toContain("收藏时间：2026/12/01");
  expect(md).toContain("### 用户备注");
  const json = JSON.parse(serializeRecordExport(exported, "json"));
  expect(json.records[0].notes).toBe(record.notes);
  expect(json.records[0].context.candles).toHaveLength(20);
});

it("refuses exporting an empty selection or collecting an ungenerated draft", () => {
  expect(() =>
    buildRecordExport({ kind: "conversations", conversations: [] }, false),
  ).toThrow("请选择");
  expect(() => captureResearchRecord(createConversation())).toThrow("请先生成");
});
