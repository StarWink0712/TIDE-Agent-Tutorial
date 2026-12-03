import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AppProviders from "./AppProviders.jsx";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";
import { useAgentTasks } from "../features/assistant/model/AgentTasksContext";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { useMcpTools } from "../features/settings/model/McpToolsContext";
import { useConnections } from "../features/settings/model/ConnectionContext";
import { createControlledTaskAdapter } from "../mocks/agentTasks";
import { deferred } from "../mocks/connectionScenarios";
import {
  addConversation,
  createConversation,
  updateConversation,
} from "../features/assistant/model/workspace";
import { toolKey } from "../features/settings/model/mcpTools";
import { saveDocument } from "../features/assistant/model/instructionDocuments";

function useControllers() {
  return {
    agent: useAgentWorkspace(),
    tasks: useAgentTasks(),
    preferences: usePreferences(),
    mcp: useMcpTools(),
    connections: useConnections(),
  };
}
async function setup(control = createControlledTaskAdapter()) {
  const hook = renderHook(useControllers, {
    wrapper: ({ children }) => (
      <AppProviders taskPreview taskAdapter={control.adapter}>
        {children}
      </AppProviders>
    ),
  });
  await waitFor(() =>
    expect(
      hook.result.current.tasks.preparedSnapshot(
        hook.result.current.agent.conversation.id,
      )?.tools,
    ).toHaveLength(1),
  );
  return { ...hook, control };
}
function start(result) {
  let id;
  act(() => {
    id = result.current.tasks.start(
      result.current.agent.conversation.id,
      result.current.tasks.preparedSnapshot(
        result.current.agent.conversation.id,
      ),
    );
  });
  return id;
}
const task = (result, id) =>
  result.current.agent.workspace.tasks.find((task) => task.id === id);
function enqueue(result, question, interrupt = false) {
  const conversationId = result.current.agent.conversation.id;
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(current, conversationId, { draft: question }),
    ),
  );
  const snapshot = result.current.tasks.preparedSnapshot(conversationId);
  act(() =>
    result.current.tasks.queue.enqueue(conversationId, snapshot, interrupt),
  );
  return snapshot;
}
function approval(result, control, id, impact = "read", callId = "lookup") {
  act(() =>
    control.emit(id, {
      type: "approval",
      callId,
      tool: task(result, id).snapshot.tools[0],
      input: { query: "cu", token: "private-token" },
      impact,
      impactDescription: "核对来源",
    }),
  );
}

it("keeps normal sending unavailable without a task adapter", () => {
  const { result } = renderHook(useControllers, {
    wrapper: ({ children }) => <AppProviders>{children}</AppProviders>,
  });
  expect(
    result.current.tasks.startBlockReason(
      result.current.agent.conversation.id,
      null,
    ),
  ).toBe("任务服务未连接");
  expect(result.current.agent.workspace.tasks).toEqual([]);
});
it("invalidates confirmed document revisions before sending", async () => {
  const { result, control } = await setup();
  const document = {
    id: "guide",
    name: "AGENTS.md",
    content: "保留来源",
    enabled: true,
    revision: 0,
  };
  const conversationId = result.current.agent.conversation.id;
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(saveDocument(current, document), conversationId, {
        documentIds: [document.id],
      }),
    ),
  );
  const snapshot = result.current.tasks.preparedSnapshot(conversationId);
  expect(snapshot.documents[0].revision).toBe(1);
  act(() =>
    result.current.agent.setWorkspace((current) =>
      saveDocument(current, { ...document, content: "修改后的规则" }),
    ),
  );
  expect(result.current.tasks.startBlockReason(conversationId, snapshot)).toBe(
    "指令文档已变化，请重新确认",
  );
  act(() => result.current.tasks.start(conversationId, snapshot));
  expect(control.requests).toHaveLength(0);
  expect(snapshot.documents[0].content).toBe("保留来源");
});
it("locks duplicate sends per conversation while allowing the next draft and a separate conversation", async () => {
  const { result, control } = await setup();
  const conversationId = result.current.agent.conversation.id;
  const snapshot = result.current.tasks.preparedSnapshot(conversationId);
  let id;
  act(() => {
    id = result.current.tasks.start(conversationId, snapshot);
    result.current.tasks.start(conversationId, snapshot);
  });
  expect(control.requests).toHaveLength(1);
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(current, conversationId, {
        draft: "next question",
        taskContext: null,
      }),
    ),
  );
  expect(task(result, id).snapshot.context.candles).toHaveLength(20);
  expect(task(result, id).snapshot.question).not.toBe("next question");
  act(() =>
    result.current.agent.setWorkspace((current) =>
      addConversation(current, {
        ...createConversation("second"),
        draft: "independent",
      }),
    ),
  );
  start(result);
  expect(control.requests).toHaveLength(2);
  expect(result.current.agent.workspace.tasks).toHaveLength(2);
});
it("waits for stop acknowledgement, allows retrying failed stop requests and ignores late output", async () => {
  const control = createControlledTaskAdapter();
  const blocked = deferred();
  control.adapter.stop = vi
    .fn()
    .mockReturnValueOnce(blocked.promise)
    .mockResolvedValue(undefined);
  const { result } = await setup(control);
  const id = start(result);
  act(() => {
    void result.current.tasks.stop(id);
    void result.current.tasks.stop(id);
  });
  expect(control.adapter.stop).toHaveBeenCalledTimes(1);
  expect(task(result, id).status).toBe("stopping");
  act(() => control.emit(id, { type: "started" }));
  expect(task(result, id).status).toBe("stopping");
  await act(async () => blocked.reject(new Error("raw-secret")));
  expect(task(result, id).controlError).toBe("UNAVAILABLE");
  await act(() => result.current.tasks.stop(id));
  expect(task(result, id).status).toBe("stopping");
  act(() => control.emit(id, { type: "stopped" }));
  expect(task(result, id).status).toBe("stopped");
  expect(control.requests[0].signal.aborted).toBe(true);
  act(() => control.emit(id, { type: "text", text: "late" }));
  expect(task(result, id).body).toBe("");
});
it("checks current authorization and service revision again before single-use approval", async () => {
  const { result, control } = await setup();
  const id = start(result);
  approval(result, control, id);
  expect(task(result, id).calls[0].input.token).toBe("[已隐藏]");
  const ref = task(result, id).snapshot.tools[0];
  act(() =>
    result.current.mcp.setToolPolicy(toolKey(ref), { authorization: "deny" }),
  );
  await act(() => result.current.tasks.decide(id, "lookup", "approve"));
  expect(control.decisions).toEqual([]);
  expect(
    result.current.tasks.approvalBlockReason(
      task(result, id),
      task(result, id).calls[0],
    ),
  ).toContain("失效");
  act(() =>
    result.current.mcp.setToolPolicy(toolKey(ref), { authorization: "ask" }),
  );
  await act(async () => {
    void result.current.tasks.decide(id, "lookup", "approve");
    await result.current.tasks.decide(id, "lookup", "approve");
  });
  expect(control.decisions).toHaveLength(1);
  expect(task(result, id).calls[0].status).toBe("approved");
  act(() => control.emit(id, { type: "call-started", callId: "lookup" }));
  act(() =>
    control.emit(id, {
      type: "call-result",
      callId: "lookup",
      output: { text: "<script>untrusted()</script>" },
      durationMs: 20,
      error: null,
    }),
  );
  expect(result.current.mcp.history[0]).toMatchObject({
    task: { id },
    status: "succeeded",
    version: ref.version,
  });
});
it("rejects trading operations even when the directory claims read-only and retains refusal history", async () => {
  const { result, control } = await setup();
  const id = start(result);
  approval(result, control, id, "trading");
  await act(() => result.current.tasks.decide(id, "lookup", "approve"));
  expect(control.decisions).toEqual([]);
  await act(() => result.current.tasks.decide(id, "lookup", "deny"));
  expect(task(result, id).calls[0].status).toBe("denied");
  expect(result.current.mcp.history[0].status).toBe("denied");
});
it("retries with a new ID and new model selection without mutating the failed task or consuming the next draft", async () => {
  const { result, control } = await setup();
  const id = start(result);
  act(() => control.emit(id, { type: "text", text: "saved partial" }));
  act(() => control.emit(id, { type: "failed", error: "DISCONNECTED" }));
  await act(() =>
    result.current.preferences.saveConfig("custom", {
      ...result.current.preferences.configs.custom,
      modelId: "next-model",
    }),
  );
  await act(() => result.current.connections.check("model:custom"));
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(current, current.activeConversationId, {
        draft: "next question",
      }),
    ),
  );
  const snapshot = result.current.tasks.preparedSnapshot(
    result.current.agent.conversation.id,
    id,
  );
  let retryId;
  act(() => {
    retryId = result.current.tasks.start(
      result.current.agent.conversation.id,
      snapshot,
      id,
    );
  });
  expect(retryId).not.toBe(id);
  expect(task(result, retryId).retryOf).toBe(id);
  expect(task(result, retryId).snapshot.model.modelId).toBe("next-model");
  expect(task(result, id).snapshot.model.modelId).toBe("task-preview");
  expect(result.current.agent.conversation.draft).toBe("next question");
  act(() => control.emit(id, { type: "started" }));
  expect(task(result, id)).toMatchObject({
    status: "failed",
    body: "saved partial",
  });
  expect(task(result, retryId)).toMatchObject({ status: "queued", body: "" });
});
it("rejects a stale confirmation after settings change and pins an existing run to its original adapter", async () => {
  const first = createControlledTaskAdapter();
  const second = createControlledTaskAdapter();
  let adapter = first.adapter;
  const { result, rerender } = renderHook(useControllers, {
    wrapper: ({ children }) => (
      <AppProviders taskPreview taskAdapter={adapter}>
        {children}
      </AppProviders>
    ),
  });
  await waitFor(() =>
    expect(
      result.current.tasks.preparedSnapshot(
        result.current.agent.conversation.id,
      )?.tools,
    ).toHaveLength(1),
  );
  const id = start(result);
  adapter = second.adapter;
  rerender();
  await act(() => result.current.tasks.stop(id));
  expect(first.stops).toEqual([id]);
  expect(second.stops).toEqual([]);
  act(() => first.emit(id, { type: "stopped" }));
  act(() =>
    result.current.agent.setWorkspace((current) =>
      updateConversation(current, current.activeConversationId, {
        draft: "next",
      }),
    ),
  );
  const snapshot = result.current.tasks.preparedSnapshot(
    result.current.agent.conversation.id,
  );
  await act(() =>
    result.current.preferences.saveConfig("custom", {
      ...result.current.preferences.configs.custom,
      modelId: "changed-model",
    }),
  );
  expect(
    result.current.tasks.startBlockReason(
      result.current.agent.conversation.id,
      snapshot,
    ),
  ).not.toBe("");
  act(() =>
    result.current.tasks.start(result.current.agent.conversation.id, snapshot),
  );
  expect(second.requests).toHaveLength(0);
});

it("keeps queue snapshots fixed and continues the queue when switching conversations", async () => {
  const { result, control } = await setup();
  const conversationId = result.current.agent.conversation.id;
  const original = start(result);
  const snapshot = enqueue(result, "第一条后续问题");
  snapshot.question = "不能改写队列";
  act(() =>
    result.current.agent.setWorkspace((current) =>
      addConversation(current, createConversation("other-queue")),
    ),
  );
  act(() =>
    control.emit(original, {
      type: "completed",
      references: [],
      artifacts: [],
    }),
  );
  await waitFor(() => expect(control.requests).toHaveLength(2));
  expect(control.requests[1].task.conversationId).toBe(conversationId);
  expect(control.requests[1].task.snapshot.question).toBe("第一条后续问题");
  expect(control.requests[1].task.snapshot.previousTaskId).toBe(original);
  expect(result.current.agent.conversation.id).toBe("other-queue");
});

it("pauses queues on failure and only resumes them after an explicit action", async () => {
  const { result, control } = await setup();
  const conversationId = result.current.agent.conversation.id;
  const original = start(result);
  enqueue(result, "失败后的问题");
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  expect(leaving.defaultPrevented).toBe(true);
  act(() => control.emit(original, { type: "failed", error: "DISCONNECTED" }));
  await waitFor(() =>
    expect(
      result.current.tasks.queue.conversations[conversationId].paused,
    ).toBe(true),
  );
  expect(control.requests).toHaveLength(1);
  act(() => result.current.tasks.queue.resume(conversationId));
  await waitFor(() => expect(control.requests).toHaveLength(2));
  expect(control.requests[1].task.snapshot.question).toBe("失败后的问题");
  const noQueue = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(noQueue);
  expect(noQueue.defaultPrevented).toBe(false);
});

it("revalidates queued model settings instead of silently changing their model", async () => {
  const { result, control } = await setup();
  const conversationId = result.current.agent.conversation.id;
  const original = start(result);
  const snapshot = enqueue(result, "固定模型的问题");
  await act(() =>
    result.current.preferences.saveConfig("custom", {
      ...result.current.preferences.configs.custom,
      modelId: "changed-model",
    }),
  );
  act(() =>
    control.emit(original, {
      type: "completed",
      references: [],
      artifacts: [],
    }),
  );
  await waitFor(() =>
    expect(
      result.current.tasks.queue.conversations[conversationId].paused,
    ).toBe(true),
  );
  const reason = result.current.tasks.startBlockReason(
    conversationId,
    snapshot,
    true,
  );
  expect(reason).not.toBe("");
  expect(result.current.tasks.queue.conversations[conversationId].reason).toBe(
    reason,
  );
  expect(control.requests).toHaveLength(1);
  expect(
    result.current.tasks.queue.conversations[conversationId].items[0].snapshot
      .model,
  ).toEqual(snapshot.model);
});

it("does not dispatch an interruption while stopping failed or a tool awaits approval", async () => {
  const { result, control } = await setup();
  const conversationId = result.current.agent.conversation.id;
  const original = start(result);
  approval(result, control, original);
  enqueue(result, "普通后续问题");
  expect(control.requests).toHaveLength(1);
  expect(control.decisions).toHaveLength(0);
  control.adapter.stop = vi.fn().mockRejectedValueOnce(new Error("offline"));
  enqueue(result, "停止后调整", true);
  await waitFor(() =>
    expect(task(result, original).controlError).not.toBeNull(),
  );
  expect(control.requests).toHaveLength(1);
  const head =
    result.current.tasks.queue.conversations[conversationId].items[0];
  act(() => result.current.tasks.queue.remove(conversationId, head.id));
  act(() => control.emit(original, { type: "stopped" }));
  await waitFor(() =>
    expect(
      result.current.tasks.queue.conversations[conversationId].paused,
    ).toBe(true),
  );
  expect(control.requests).toHaveLength(1);
  expect(
    result.current.tasks.queue.conversations[conversationId].items[0].snapshot
      .question,
  ).toBe("普通后续问题");
});
