import { isRecord } from "../../../shared/lib/configValidation";
import { ReadFailure } from "../../../shared/lib/readResource";
import type { ServiceDescriptor } from "./ConnectionContext";

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export interface McpTool {
  id: string;
  name: string;
  version: string;
  description: string;
  inputSchema: JsonValue;
  outputExample: JsonValue;
  readOnlyHint: boolean | null;
  available: boolean;
}
export interface McpDirectory {
  tools: McpTool[];
  isSample: boolean;
}
export type McpDirectoryLoader = (
  service: ServiceDescriptor,
  signal: AbortSignal,
) => Promise<unknown>;
export type ToolRef = { serviceId: string; toolId: string; version: string };
export type Authorization = "ask" | "deny";
export interface ToolPolicy {
  enabled: boolean;
  authorization: Authorization;
  scope: "selected" | "all";
}
export const defaultToolPolicy: ToolPolicy = {
  enabled: true,
  authorization: "ask",
  scope: "selected",
};
export function toolKey(ref: ToolRef) {
  return JSON.stringify([ref.serviceId, ref.toolId, ref.version]);
}

export function parseJson(value: unknown, depth = 0): JsonValue {
  if (depth > 30) throw new ReadFailure("UNAVAILABLE");
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value))
    return value.map((item) => parseJson(item, depth + 1));
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        parseJson(item, depth + 1),
      ]),
    );
  throw new ReadFailure("UNAVAILABLE");
}
export function parseMcpDirectory(value: unknown): McpDirectory {
  if (
    !isRecord(value) ||
    !Array.isArray(value.tools) ||
    typeof value.isSample !== "boolean"
  )
    throw new ReadFailure("UNAVAILABLE");
  const tools = value.tools.map((item): McpTool => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      typeof item.version !== "string" ||
      !item.version.trim() ||
      typeof item.description !== "string" ||
      typeof item.available !== "boolean" ||
      (item.readOnlyHint !== null && typeof item.readOnlyHint !== "boolean")
    )
      throw new ReadFailure("UNAVAILABLE");
    return {
      id: item.id,
      name: item.name,
      version: item.version,
      description: item.description,
      available: item.available,
      readOnlyHint: item.readOnlyHint,
      inputSchema: parseJson(item.inputSchema),
      outputExample: parseJson(item.outputExample),
    };
  });
  if (new Set(tools.map((tool) => tool.id)).size !== tools.length)
    throw new ReadFailure("UNAVAILABLE");
  return { tools, isSample: value.isSample };
}

// Unsupported schemas remain visible but cannot be selected for use.
export function schemaIssue(schema: JsonValue, root = true): string {
  if (!isRecord(schema)) return "参数结构不是对象";
  const allowed = [
    "type",
    "title",
    "description",
    "properties",
    "required",
    "additionalProperties",
    "items",
    "enum",
    "default",
  ];
  const unknown = Object.keys(schema).find((key) => !allowed.includes(key));
  if (unknown) return `尚不支持参数规则：${unknown}`;
  if (
    typeof schema.type !== "string" ||
    ![
      "object",
      "array",
      "string",
      "number",
      "integer",
      "boolean",
      "null",
    ].includes(schema.type)
  )
    return "存在未知参数类型";
  if (root && schema.type !== "object") return "顶层参数必须为 object";
  if (schema.type === "object") {
    if (schema.properties !== undefined && !isRecord(schema.properties))
      return "properties 格式无效";
    for (const child of Object.values(schema.properties || {})) {
      const issue = schemaIssue(parseJson(child), false);
      if (issue) return issue;
    }
    if (
      schema.required !== undefined &&
      (!Array.isArray(schema.required) ||
        schema.required.some(
          (key) =>
            typeof key !== "string" ||
            !isRecord(schema.properties) ||
            !(key in schema.properties),
        ))
    )
      return "required 包含未知参数";
    if (
      schema.additionalProperties !== undefined &&
      typeof schema.additionalProperties !== "boolean"
    )
      return "尚不支持动态属性规则";
  }
  if (schema.type === "array")
    return schema.items === undefined
      ? "数组缺少 items 定义"
      : schemaIssue(parseJson(schema.items), false);
  if (
    schema.enum !== undefined &&
    (!Array.isArray(schema.enum) || !schema.enum.length)
  )
    return "enum 格式无效";
  return "";
}
export function toolBlockReason(
  connected: boolean,
  tool: McpTool,
  serviceAuthorization: Authorization,
  policy: ToolPolicy,
) {
  if (!connected) return "服务未连接";
  if (!tool.available) return "工具不可用";
  if (!policy.enabled) return "工具已禁用";
  if (serviceAuthorization === "deny" || policy.authorization === "deny")
    return "已拒绝授权";
  return schemaIssue(tool.inputSchema);
}
