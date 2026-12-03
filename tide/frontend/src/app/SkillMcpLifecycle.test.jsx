import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AppProviders from "./AppProviders.jsx";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import {
  saveSkill,
  removeSkill,
  updateConversation,
  setSkillEnabled,
} from "../features/assistant/model/workspace";
import { createImportedSkill } from "../features/assistant/model/skillImport";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useConnections } from "../features/settings/model/ConnectionContext";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import { toolKey } from "../features/settings/model/mcpTools";
import { deferred } from "../mocks/connectionScenarios";
import {
  sampleMcpCalls,
  sampleMcpDirectory,
  sampleSkillPackage,
  sampleMcpLoader,
  sampleSkillImport,
} from "../mocks/skillMcp";
import { mockMarketData } from "../mocks/marketDataSource";
import { captureResearchContext } from "../features/assistant/model/research";
import { buildRecordExport } from "../features/assistant/model/recordExport";

const imported = createImportedSkill(
  {
    name: "外部资料",
    identifier: "external",
    method: "repository",
    url: "https://example.com/repo",
    files: [],
    path: "",
    ref: "",
  },
  "skill-one",
);
const service = {
  id: "service-one",
  name: "资料服务",
  url: "https://example.com/mcp",
  auth: "bearer",
  token: "known-secret",
  enabled: true,
};
function useControllers() {
  return {
    agent: useAgentWorkspace(),
    preferences: usePreferences(),
    connections: useConnections(),
    mcp: useMcpTools(),
  };
}
function setup(props = {}) {
  return renderHook(useControllers, {
    wrapper: ({ children }) => (
      <AppProviders {...props}>{children}</AppProviders>
    ),
  });
}

it("isolates cancelled, replaced and removed Skill imports and locks duplicate requests", async () => {
  const pending = deferred();
  const adapter = vi.fn(() => pending.promise);
  const { result } = setup({ skillImportAdapter: adapter });
  act(() =>
    result.current.agent.setWorkspace((current) =>
      saveSkill(current, imported),
    ),
  );
  act(() => {
    void result.current.agent.skillImports.start(imported.id);
    void result.current.agent.skillImports.start(imported.id);
  });
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(result.current.agent.skillImports.states[imported.id].status).toBe(
    "loading",
  );
  act(() =>
    result.current.agent.setWorkspace((current) =>
      saveSkill(current, { ...imported, name: "新来源" }),
    ),
  );
  expect(adapter.mock.calls[0][1].aborted).toBe(true);
  await act(async () => pending.resolve(sampleSkillPackage));
  expect(result.current.agent.skillImports.states[imported.id]).toBeUndefined();
  expect(result.current.agent.workspace.skills[0].package).toBeUndefined();
  await act(() => result.current.agent.skillImports.start(imported.id));
  act(() => result.current.agent.skillImports.cancel(imported.id));
  act(() => result.current.agent.skillImports.confirm(imported.id));
  expect(result.current.agent.workspace.skills[0].package).toBeUndefined();
  await act(() => result.current.agent.skillImports.start(imported.id));
  act(() =>
    result.current.agent.setWorkspace((current) =>
      removeSkill(current, imported.id),
    ),
  );
  act(() => result.current.agent.skillImports.confirm(imported.id));
  expect(result.current.agent.workspace.skills).toEqual([]);
});

it("keeps import validation separate from confirmation and preserves Skill versions in research records", async () => {
  const { result } = setup({ skillImportAdapter: sampleSkillImport });
  act(() =>
    result.current.agent.setWorkspace((current) =>
      saveSkill(current, imported),
    ),
  );
  await act(() => result.current.agent.skillImports.start(imported.id));
  expect(result.current.agent.workspace.skills[0].package).toBeUndefined();
  act(() => result.current.agent.skillImports.confirm(imported.id));
  expect(result.current.agent.workspace.skills[0]).toMatchObject({
    revision: 2,
    enabled: false,
    package: { version: "1.2.0" },
  });
  act(() =>
    result.current.agent.setWorkspace((current) =>
      setSkillEnabled(current, imported.id, true),
    ),
  );
  const contract = mockMarketData.contracts[0];
  act(() =>
    result.current.agent.prepareResearch(
      captureResearchContext(
        contract,
        "日K",
        mockMarketData.getCandles(contract, "日K"),
      ),
    ),
  );
  const id = result.current.agent.conversation.id;
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(current, id, { skillIds: [imported.id] }),
    ),
  );
  act(() => result.current.agent.analyzeResearch(id));
  act(() => result.current.agent.saveResearchRecord(id));
  act(() =>
    result.current.agent.setWorkspace((current) =>
      saveSkill(current, { ...imported, name: "新版" }),
    ),
  );
  expect(
    result.current.agent.workspace.records[0].selectedSkills[0],
  ).toMatchObject({ name: "外部资料", version: "1.2.0", revision: 2 });
  expect(
    JSON.stringify(
      buildRecordExport(
        { kind: "record", record: result.current.agent.workspace.records[0] },
        false,
      ),
    ),
  ).toContain('"version":"1.2.0"');
});

it("aborts stale directories on config revision and permits a later fresh read", async () => {
  const pending = deferred();
  const loader = vi
    .fn()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(sampleMcpDirectory);
  const { result } = setup({
    mcpDirectoryLoader: loader,
    connectionProbe: async () => {},
  });
  act(() => result.current.preferences.saveMcpService(service));
  await act(() => result.current.connections.check("mcp:service-one"));
  act(() => {
    void result.current.mcp.load(service.id);
    void result.current.mcp.load(service.id);
  });
  expect(loader).toHaveBeenCalledTimes(1);
  act(() =>
    result.current.preferences.saveMcpService({
      ...service,
      url: "https://example.com/new",
    }),
  );
  expect(loader.mock.calls[0][1].aborted).toBe(true);
  await act(async () => pending.resolve(sampleMcpDirectory));
  expect(result.current.mcp.options).toEqual([]);
  await act(() => result.current.connections.check("mcp:service-one"));
  await act(() => result.current.mcp.load(service.id));
  expect(result.current.mcp.options).toHaveLength(2);
});

it("prunes conversation tool selections on deny, disable, removal and version changes", async () => {
  let directory = sampleMcpDirectory;
  const { result } = setup({
    mcpDirectoryLoader: async () => directory,
    connectionProbe: async () => {},
  });
  act(() => result.current.preferences.saveMcpService(service));
  await act(() => result.current.connections.check("mcp:service-one"));
  await act(() => result.current.mcp.load(service.id));
  const ref = result.current.mcp.options[0].ref;
  const select = () =>
    act(() =>
      result.current.agent.setWorkspace((current) =>
        updateConversation(current, current.activeConversationId, {
          toolSelections: [ref],
        }),
      ),
    );
  select();
  act(() => result.current.mcp.setServiceAuthorization(service.id, "deny"));
  expect(result.current.agent.conversation.toolSelections).toEqual([]);
  act(() => result.current.mcp.setServiceAuthorization(service.id, "ask"));
  select();
  act(() => result.current.mcp.setToolPolicy(toolKey(ref), { enabled: false }));
  expect(result.current.agent.conversation.toolSelections).toEqual([]);
  act(() => result.current.mcp.setToolPolicy(toolKey(ref), { enabled: true }));
  select();
  directory = {
    ...sampleMcpDirectory,
    tools: [{ ...sampleMcpDirectory.tools[0], version: "v2" }],
  };
  await act(() => result.current.mcp.load(service.id));
  expect(result.current.agent.conversation.toolSelections).toEqual([]);
  expect(result.current.mcp.options[0].ref.version).toBe("v2");
  act(() => result.current.preferences.toggleMcpService(service.id));
  expect(result.current.mcp.options).toEqual([]);
  act(() => result.current.preferences.removeMcpService(service.id));
  expect(result.current.mcp.options).toEqual([]);
});

it("keeps safe immutable history after credentials rotate or the service is deleted", async () => {
  const call = { ...sampleMcpCalls[0], output: { text: "known-secret" } };
  let calls = [];
  const wrapper = ({ children }) => (
    <AppProviders mcpCallRecords={calls} mcpDirectoryLoader={sampleMcpLoader}>
      {children}
    </AppProviders>
  );
  const { result, rerender } = renderHook(useControllers, { wrapper });
  act(() => result.current.preferences.saveMcpService(service));
  calls = [call];
  rerender();
  expect(result.current.mcp.history[0].output).toEqual({ text: "[已隐藏]" });
  act(() =>
    result.current.preferences.saveMcpService({
      ...service,
      token: "new-secret",
      name: "新版服务",
    }),
  );
  act(() => result.current.preferences.removeMcpService(service.id));
  expect(result.current.mcp.history[0].serviceName).toBe("研究资料");
  expect(JSON.stringify(result.current.mcp.history)).not.toContain(
    "known-secret",
  );
});

it("invalidates pending results when adapters are replaced and accepts empty tool catalogs", async () => {
  const oldSkill = deferred();
  const oldTools = deferred();
  const oldImport = vi.fn(() => oldSkill.promise);
  const oldLoader = vi.fn(() => oldTools.promise);
  let importAdapter = oldImport;
  let loader = oldLoader;
  const probe = async () => {};
  const wrapper = ({ children }) => (
    <AppProviders
      skillImportAdapter={importAdapter}
      mcpDirectoryLoader={loader}
      connectionProbe={probe}
    >
      {children}
    </AppProviders>
  );
  const { result, rerender } = renderHook(useControllers, { wrapper });
  act(() => {
    result.current.preferences.saveMcpService(service);
    result.current.agent.setWorkspace((current) =>
      saveSkill(current, imported),
    );
  });
  await act(() => result.current.connections.check("mcp:service-one"));
  act(() => {
    void result.current.agent.skillImports.start(imported.id);
    void result.current.mcp.load(service.id);
  });
  importAdapter = sampleSkillImport;
  loader = async () => ({ isSample: true, tools: [] });
  rerender();
  expect(oldImport.mock.calls[0][1].aborted).toBe(true);
  expect(oldLoader.mock.calls[0][1].aborted).toBe(true);
  await act(async () => {
    oldSkill.resolve(sampleSkillPackage);
    oldTools.resolve(sampleMcpDirectory);
  });
  expect(result.current.agent.skillImports.states[imported.id]).toBeUndefined();
  expect(result.current.mcp.options).toEqual([]);
  await act(() => result.current.agent.skillImports.start(imported.id));
  await act(() => result.current.mcp.load(service.id));
  expect(result.current.agent.skillImports.states[imported.id].status).toBe(
    "review",
  );
  expect(result.current.mcp.states[service.id]).toMatchObject({
    status: "ready",
    directory: { tools: [] },
  });
});

it("rejects malformed directory responses without exposing raw adapter errors", async () => {
  const loader = vi
    .fn()
    .mockRejectedValueOnce(new Error("Bearer hidden-secret"))
    .mockResolvedValueOnce({ tools: [{ id: "broken" }], isSample: true })
    .mockImplementation(sampleMcpLoader);
  const { result } = setup({
    connectionProbe: async () => {},
    mcpDirectoryLoader: loader,
  });
  act(() => result.current.preferences.saveMcpService(service));
  await act(() => result.current.connections.check("mcp:service-one"));
  for (let attempt = 0; attempt < 2; attempt++) {
    await act(() => result.current.mcp.load(service.id));
    expect(result.current.mcp.states[service.id]).toMatchObject({
      status: "failed",
      error: "UNAVAILABLE",
    });
    expect(JSON.stringify(result.current.mcp.states)).not.toContain(
      "hidden-secret",
    );
  }
  await act(() => result.current.mcp.load(service.id));
  expect(result.current.mcp.options).toHaveLength(2);
});
