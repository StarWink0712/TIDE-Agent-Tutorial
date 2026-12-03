import { expect, it } from "vitest";
import { sampleMcpDirectory, sampleMcpCalls } from "../../../mocks/skillMcp";
import {
  defaultToolPolicy,
  parseMcpDirectory,
  schemaIssue,
  toolBlockReason,
  toolKey,
  type JsonValue,
} from "./mcpTools";
import { callSnapshot, exportCalls, redactJson, redactText } from "./mcpCalls";

it("redacts credential strings inside encoded JSON and cookie summaries", () => {
  expect(
    redactText('{"api_key": "private-value", "password": "a long secret"}', []),
  ).not.toMatch(/private-value|a long secret/);
  expect(redactJson({ Cookie: "session=private-cookie" }, [])).toEqual({
    Cookie: "[已隐藏]",
  });
});

it("scopes tool IDs by service and version and rejects duplicate IDs within a service", () => {
  expect(parseMcpDirectory(sampleMcpDirectory)).toEqual(sampleMcpDirectory);
  expect(
    toolKey({ serviceId: "one", toolId: "search", version: "1" }),
  ).not.toBe(toolKey({ serviceId: "two", toolId: "search", version: "1" }));
  expect(() =>
    parseMcpDirectory({
      ...sampleMcpDirectory,
      tools: [sampleMcpDirectory.tools[0], sampleMcpDirectory.tools[0]],
    }),
  ).toThrow();
  expect(() =>
    parseMcpDirectory({ tools: [{ id: "x" }], isSample: true }),
  ).toThrow();
});
it("keeps unknown types, references and composite schemas visible but unavailable", () => {
  expect(schemaIssue(sampleMcpDirectory.tools[0].inputSchema)).toBe("");
  const schemas: JsonValue[] = [
    { type: "object", properties: { x: { type: "date" } } },
    { type: "object", anyOf: [] },
    { type: "object", properties: { x: { $ref: "x" } } },
    { type: "array" },
    { type: "object", required: ["missing"] },
  ];
  for (const schema of schemas) expect(schemaIssue(schema)).not.toBe("");
});
it("composes service and tool policies without granting automatic execution for read-only hints", () => {
  const tool = sampleMcpDirectory.tools[0];
  expect(defaultToolPolicy).toEqual({
    enabled: true,
    authorization: "ask",
    scope: "selected",
  });
  expect(toolBlockReason(true, tool, "ask", defaultToolPolicy)).toBe("");
  expect(toolBlockReason(false, tool, "ask", defaultToolPolicy)).toBe(
    "服务未连接",
  );
  expect(toolBlockReason(true, tool, "deny", defaultToolPolicy)).toBe(
    "已拒绝授权",
  );
  expect(
    toolBlockReason(true, tool, "ask", {
      ...defaultToolPolicy,
      enabled: false,
    }),
  ).toBe("工具已禁用");
  expect(
    toolBlockReason(true, tool, "ask", {
      ...defaultToolPolicy,
      authorization: "deny",
    }),
  ).toBe("已拒绝授权");
});
it("redacts nested credentials, known secret values and URL parameters in displayed and exported calls", () => {
  const call = callSnapshot(
    {
      ...sampleMcpCalls[0],
      input: {
        ...sampleMcpCalls[0],
        headers: { authorization: "secret-header" },
        credentials: { password: "secret-pass" },
        text: "known-secret Bearer free-secret token=url-secret https://user:pwd@example.com/?foo=private",
      },
    },
    ["known-secret"],
  );
  const exported = exportCalls([call]);
  expect(exported).not.toMatch(
    /secret-header|secret-pass|known-secret|free-secret|url-secret|user:pwd|foo=private|trade-password|sample-secret/,
  );
  expect(exported).toContain("已隐藏");
  expect(JSON.parse(exported)[0]).not.toHaveProperty("serviceId");
  expect(
    redactJson(
      { authCode: "trade-auth", nested: [{ API_KEY: "api-secret" }] },
      [],
    ),
  ).toEqual({ authCode: "[已隐藏]", nested: [{ API_KEY: "[已隐藏]" }] });
});
