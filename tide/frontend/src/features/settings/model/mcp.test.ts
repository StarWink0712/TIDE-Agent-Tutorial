import { expect, test } from "vitest";
import { saveMcp, validateMcp, type McpService } from "./mcp";

const service: McpService = {
  id: "one",
  name: "Research",
  url: "https://example.com/mcp",
  auth: "none",
  token: "",
  enabled: true,
};

test("MCP configuration requires a unique name, HTTP(S) URL and selected credentials", () => {
  expect(validateMcp(service, [])).toEqual({});
  expect(
    validateMcp({ ...service, url: "http://localhost:3000/mcp" }, []),
  ).toEqual({});
  expect(validateMcp({ ...service, name: " " }, []).name).toBeTruthy();
  expect(validateMcp(service, [service]).name).toBeTruthy();
  expect(validateMcp(service, [service], service.id)).toEqual({});
  for (const url of [
    "invalid",
    "file:///mcp",
    "https://user:pass@example.com/mcp",
    "https://example.com/mcp#fragment",
  ]) {
    expect(validateMcp({ ...service, url }, []).url).toBeTruthy();
  }
  expect(validateMcp({ ...service, auth: "bearer" }, []).token).toBeTruthy();
  expect(
    validateMcp({ ...service, auth: "bearer", token: "test-token" }, []),
  ).toEqual({});
});

test("saving MCP configurations trims fields, replaces by ID, and clears unused tokens", () => {
  const saved = saveMcp([], {
    ...service,
    name: " Research ",
    url: ` ${service.url} `,
    auth: "bearer",
    token: " test-token ",
  });
  expect(saved[0]).toEqual({ ...service, auth: "bearer", token: "test-token" });
  const edited = saveMcp(saved, { ...saved[0], name: "Renamed", auth: "none" });
  expect(edited).toEqual([{ ...service, name: "Renamed" }]);
  expect(saved[0].token).toBe("test-token");
});
