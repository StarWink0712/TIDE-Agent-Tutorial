import { expect, it } from "vitest";
import { taskFixtureSnapshot } from "../../../mocks/agentTasks";
import {
  createTask,
  finishTask,
  reduceTaskEvent,
  referenceAvailable,
  retryTaskAllowed,
  resolveTaskModel,
  type TaskEventPayload,
  type AgentTask,
} from "./tasks";
import { createAgentWorkspace, deleteConversation } from "./workspace";
import { buildRecordExport, serializeRecordExport } from "./recordExport";

it("selects only configured models and keeps the requested provider when unavailable", () => {
  const configured = { ...taskFixtureSnapshot().model, available: true };
  const unavailable = {
    ...configured,
    providerId: "offline",
    available: false,
  };
  expect(resolveTaskModel([], null)).toBeNull();
  expect(resolveTaskModel([unavailable, configured], null)).toBe(configured);
  expect(resolveTaskModel([unavailable, configured], "offline")).toBe(
    unavailable,
  );
  expect(resolveTaskModel([unavailable], null)).toBe(unavailable);
});

function event(
  task: AgentTask,
  sequence: number,
  payload: TaskEventPayload,
  eventId = `${sequence}`,
) {
  return {
    taskId: task.id,
    eventId,
    sequence,
    at: "2026-12-01T12:00:00+08:00",
    ...payload,
  };
}
it("captures independent question, chart samples, model and tool versions", () => {
  const snapshot = taskFixtureSnapshot();
  const task = createTask("conversation-1", snapshot);
  snapshot.question = "new question";
  snapshot.model.modelId = "next-model";
  snapshot.tools[0].version = "v2";
  if (snapshot.context) snapshot.context.candles[0].close = -1;
  expect(task.snapshot.question).toBe("核对这个区间");
  expect(task.snapshot.model.modelId).toBe("task-preview");
  expect(task.snapshot.tools[0].version).toBe("2026-11");
  expect(task.snapshot.context?.candles[0].close).not.toBe(-1);
});
it("buffers reordered events, deduplicates IDs and sequences, and never reopens a terminal task", () => {
  let task = createTask("c", taskFixtureSnapshot());
  const text = event(task, 2, { type: "text", text: "partial" });
  task = reduceTaskEvent(task, text);
  expect(task.body).toBe("");
  task = reduceTaskEvent(
    task,
    event(task, 3, { type: "completed", references: [], artifacts: [] }),
  );
  task = reduceTaskEvent(task, text);
  task = reduceTaskEvent(task, event(task, 1, { type: "started" }));
  expect(task.body).toBe("partial");
  expect(task.status).toBe("completed");
  expect(
    reduceTaskEvent(task, event(task, 4, { type: "text", text: "late" })),
  ).toBe(task);
  expect(reduceTaskEvent(task, { ...text, taskId: "other" })).toBe(task);
});
it("honors stop acknowledgements even if an earlier stream event is missing", () => {
  let task = createTask("c", taskFixtureSnapshot());
  task = { ...task, status: "stopping", body: "saved partial" };
  task = reduceTaskEvent(task, event(task, 1, { type: "started" }));
  expect(task.status).toBe("stopping");
  task = reduceTaskEvent(task, event(task, 4, { type: "stopped" }));
  expect(task.status).toBe("stopped");
  expect(task.body).toBe("saved partial");
  expect(
    reduceTaskEvent(task, event(task, 2, { type: "text", text: "late" })),
  ).toBe(task);
});
it("requires a selected tool and a single-use approval before accepting call execution", () => {
  let task = createTask("c", taskFixtureSnapshot());
  const tool = task.snapshot.tools[0];
  const request = event(task, 1, {
    type: "approval",
    callId: "call",
    tool,
    input: {},
    impact: "read",
    impactDescription: "只读",
  });
  task = reduceTaskEvent(task, request);
  expect(task.status).toBe("awaiting_approval");
  const unapproved = reduceTaskEvent(
    task,
    event(task, 2, { type: "call-started", callId: "call" }),
  );
  expect(unapproved).toMatchObject({ status: "failed", error: "FORBIDDEN" });
  task = {
    ...task,
    calls: task.calls.map((call) => ({ ...call, status: "approved" })),
  };
  task = reduceTaskEvent(
    task,
    event(task, 2, { type: "call-started", callId: "call" }),
  );
  task = reduceTaskEvent(
    task,
    event(task, 3, {
      type: "call-result",
      callId: "call",
      output: { result: "ok" },
      error: null,
      durationMs: 12,
    }),
  );
  expect(task.calls[0].status).toBe("succeeded");
  expect(
    reduceTaskEvent(
      task,
      event(task, 4, { type: "call-started", callId: "call" }),
    ).calls[0].status,
  ).toBe("succeeded");
  const unknown = createTask("c", taskFixtureSnapshot());
  expect(
    reduceTaskEvent(
      unknown,
      event(unknown, 1, {
        type: "approval",
        callId: "call",
        tool: { ...tool, serviceId: "other" },
        input: {},
        impact: "read",
        impactDescription: "",
      }),
    ).error,
  ).toBe("FORBIDDEN");
});
it("does not mark unresolved calls as completed, and only retries known read-only failures", () => {
  let task = createTask("c", taskFixtureSnapshot());
  task = reduceTaskEvent(
    task,
    event(task, 1, {
      type: "approval",
      callId: "call",
      tool: task.snapshot.tools[0],
      input: {},
      impact: "unknown",
      impactDescription: "",
    }),
  );
  task = reduceTaskEvent(
    task,
    event(task, 2, { type: "completed", references: [], artifacts: [] }),
  );
  expect(task.status).toBe("failed");
  task = finishTask(
    task,
    "failed",
    "2026-12-01T12:00:00+08:00",
    "DISCONNECTED",
  );
  expect(task.calls[0].status).toBe("unknown");
  expect(retryTaskAllowed(task)).toBe(false);
  expect(retryTaskAllowed({ ...task, calls: [] })).toBe(true);
  expect(
    retryTaskAllowed({
      ...task,
      calls: [],
      snapshot: {
        ...task.snapshot,
        source: { ...task.snapshot.source, readOnlyAnalysis: false },
      },
    }),
  ).toBe(false);
});
it("resolves citations only inside the task's exact input snapshot", () => {
  const task = createTask("c", taskFixtureSnapshot());
  const candles = task.snapshot.context?.candles;
  const last = candles?.at(-1);
  if (!candles || !last) throw new Error("Missing fixture");
  const reference = {
    id: "range",
    title: "样本",
    startTime: candles[0].time,
    endTime: last.time,
  };
  expect(referenceAvailable(task, reference)).toBe(true);
  expect(referenceAvailable(task, { ...reference, startTime: null })).toBe(
    false,
  );
  expect(
    referenceAvailable(task, {
      ...reference,
      endTime: reference.startTime - 1,
    }),
  ).toBe(false);
});
it("blocks deletion of running conversations and exports tasks through a whitelist", () => {
  const workspace = createAgentWorkspace();
  const task = createTask(
    workspace.activeConversationId,
    taskFixtureSnapshot(),
  );
  workspace.tasks.push(task);
  expect(() =>
    deleteConversation(workspace, workspace.activeConversationId),
  ).toThrow("请先停止");
  task.snapshot.question = "private-user-question";
  Object.assign(task, { apiKey: "private-key" });
  Object.assign(task.snapshot.model, { endpoint: "private-endpoint" });
  task.body = "<script>alert(1)</script>";
  const target = {
    kind: "conversations",
    conversations: workspace.conversations,
    tasks: workspace.tasks,
  } satisfies Parameters<typeof buildRecordExport>[0];
  const exported = buildRecordExport(target, false);
  expect(JSON.stringify(exported)).not.toMatch(
    /private-user-question|private-key|private-endpoint|pendingEvents|eventIds/,
  );
  expect(serializeRecordExport(exported, "md")).toContain("```text\n<script>");
  expect(JSON.stringify(buildRecordExport(target, true))).toContain(
    "private-user-question",
  );
  workspace.tasks[0] = finishTask(task, "stopped", "2026-12-01T12:00:00+08:00");
  expect(
    deleteConversation(workspace, workspace.activeConversationId).tasks,
  ).toEqual([]);
});
