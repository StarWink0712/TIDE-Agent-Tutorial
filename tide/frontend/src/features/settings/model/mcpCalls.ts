import {
  failureMessages,
  type FailureCode,
} from "../../../shared/lib/readResource";
import type { JsonValue } from "./mcpTools";

// The adapter supplies structured summaries, not raw HTTP envelopes or credentials.
export interface McpCall {
  id: string;
  serviceId: string;
  serviceName: string;
  toolId: string;
  toolName: string;
  version: string;
  startedAt: string;
  durationMs: number | null;
  status: "succeeded" | "failed" | "denied" | "cancelled" | "unknown";
  input: JsonValue;
  output: JsonValue;
  errorCode: FailureCode | null;
  task: { id: string; title: string } | null;
  isSample: boolean;
}
const sensitiveKey =
  /token|authorization|headers?|password|passwd|secret|api.?key|auth.?code|credential|cookie|密码|密钥|认证|口令/i;
export function redactText(text: string, secrets: string[]) {
  let result = text;
  for (const secret of secrets
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)) {
    result = result.replaceAll(secret, "[已隐藏]");
  }
  return result
    .replace(/Bearer\s+[^\s"',;]+/gi, "Bearer [已隐藏]")
    .replace(
      /((?:token|authorization|password|passwd|secret|api[_-]?key|auth[_-]?code|cookie|密码|密钥)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;]+)/gi,
      "$1[已隐藏]",
    )
    .replace(/https?:\/\/[^\s<>"']+/gi, (url) => {
      try {
        const parsed = new URL(url);
        parsed.username = "";
        parsed.password = "";
        parsed.search = "";
        parsed.hash = "";
        return parsed.toString();
      } catch {
        return "[地址已隐藏]";
      }
    });
}
export function redactJson(value: JsonValue, secrets: string[]): JsonValue {
  if (typeof value === "string") return redactText(value, secrets);
  if (Array.isArray(value))
    return value.map((item) => redactJson(item, secrets));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        redactText(key, secrets),
        sensitiveKey.test(key) ? "[已隐藏]" : redactJson(item, secrets),
      ]),
    );
  return value;
}
export function callSnapshot(call: McpCall, secrets: string[]): McpCall {
  return {
    id: call.id,
    serviceId: call.serviceId,
    toolId: redactText(call.toolId, secrets),
    serviceName: redactText(call.serviceName, secrets),
    toolName: redactText(call.toolName, secrets),
    version: redactText(call.version, secrets),
    startedAt: call.startedAt,
    durationMs: call.durationMs,
    status: call.status,
    input: redactJson(call.input, secrets),
    output: redactJson(call.output, secrets),
    errorCode: call.errorCode,
    task: call.task
      ? { id: call.task.id, title: redactText(call.task.title, secrets) }
      : null,
    isSample: call.isSample,
  };
}
export function exportCalls(calls: McpCall[]) {
  // Keep routing IDs and arbitrary transport fields out of exported diagnostics.
  return JSON.stringify(
    calls.map((call) => ({
      service: call.serviceName,
      tool: call.toolName,
      version: call.version,
      startedAt: call.startedAt,
      durationMs: call.durationMs,
      status: call.status,
      input: redactJson(call.input, []),
      output: redactJson(call.output, []),
      error: call.errorCode ? failureMessages[call.errorCode] : null,
      task: call.task?.title || null,
      isSample: call.isSample,
    })),
    null,
    2,
  );
}
