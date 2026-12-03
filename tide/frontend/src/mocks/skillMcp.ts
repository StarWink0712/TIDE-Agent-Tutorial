import type {
  SkillPackage,
  SkillImportAdapter,
} from "../features/assistant/model/skillDetails";
import type {
  McpDirectory,
  McpDirectoryLoader,
} from "../features/settings/model/mcpTools";
import type { McpCall } from "../features/settings/model/mcpCalls";

export const sampleSkillPackage: SkillPackage = {
  version: "1.2.0",
  commit: "9f2a71c",
  description: "按资料来源整理研究摘要。",
  instructions:
    "# 资料研究\n\n1. 核对来源和日期。\n2. 汇总事实，保留引用。\n3. 列出缺失信息。\n\n<script>alert('untrusted')</script>",
  files: [
    { path: "SKILL.md", bytes: 240 },
    { path: "references/guide.md", bytes: 120 },
  ],
  dependencies: [
    {
      id: "market-data",
      name: "行情数据服务",
      status: "ready",
      detail: "可读取行情快照",
    },
  ],
  runtimeReady: true,
  isSample: true,
};
export const sampleSkillImport: SkillImportAdapter = async () =>
  structuredClone(sampleSkillPackage);
export const sampleMcpDirectory: McpDirectory = {
  isSample: true,
  tools: [
    {
      id: "search",
      name: "检索资料",
      version: "2026-11",
      description: "按关键词检索资料并返回来源。",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "关键词" },
          limit: { type: "integer", description: "返回数量" },
        },
        required: ["query"],
        additionalProperties: false,
      },
      outputExample: { items: [{ title: "交易所公告", source: "交易所" }] },
      available: true,
      readOnlyHint: true,
    },
    {
      id: "nested",
      name: "复合参数",
      version: "1",
      description: "包含当前不支持的引用类型。",
      inputSchema: {
        type: "object",
        properties: { filter: { $ref: "#/$defs/filter" } },
      },
      outputExample: null,
      available: true,
      readOnlyHint: null,
    },
  ],
};
export const sampleMcpLoader: McpDirectoryLoader = async () =>
  structuredClone(sampleMcpDirectory);
export const sampleMcpCalls: McpCall[] = [
  {
    id: "call-1",
    serviceId: "service-one",
    serviceName: "研究资料",
    toolId: "search",
    toolName: "检索资料",
    version: "2026-11",
    startedAt: "2026-12-01T08:30:00+08:00",
    durationMs: 128,
    status: "succeeded",
    input: {
      query: "铜库存",
      authorization: "Bearer sample-secret",
      nested: { tradingPassword: "trade-password" },
    },
    output: {
      items: [{ title: "库存周报", content: "<img src=x onerror=alert(1)>" }],
    },
    errorCode: null,
    task: { id: "task-1", title: "铜库存研究" },
    isSample: true,
  },
];
