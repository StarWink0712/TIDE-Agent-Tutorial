import type { ResearchContext } from "./research";
import type { SkillSnapshot } from "./skillDetails";
import type { FailureCode } from "../../../shared/lib/readResource";
import type { JsonValue } from "../../settings/model/mcpTools";
import type { InstructionDocument } from "./types";
import type { SkillDefinition } from "./types";
import type { ConversationDraft } from "./types";
import {
  mergeContent,
  type AssistantContent,
  type ContentBody,
  type ContentSnapshot,
} from "./content";
import type { GeneralToolServices } from "./generalTools";
import type { ConversationQueue } from "./useTaskQueue";

export type TaskStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "stopping"
  | "completed"
  | "failed"
  | "stopped";
export const taskLabels: Record<TaskStatus, string> = {
  queued: "等待执行",
  running: "执行中",
  awaiting_approval: "等待确认",
  stopping: "停止中",
  completed: "已完成",
  failed: "失败",
  stopped: "已停止",
};
export interface TaskModel {
  providerId: string;
  providerName: string;
  modelId: string;
  revision: number;
}
export function resolveTaskModel(
  models: (TaskModel & { available: boolean })[],
  providerId: string | null | undefined,
) {
  return (
    models.find((model) => model.providerId === providerId) ??
    models.find((model) => model.available) ??
    models[0] ??
    null
  );
}
export interface TaskTool {
  serviceId: string;
  serviceName: string;
  toolId: string;
  name: string;
  version: string;
  serviceRevision: number;
  description: string;
}
export interface TaskSnapshot {
  contextText?: string;
  content?: ContentSnapshot | null;
  question: string;
  context: ResearchContext | null;
  model: TaskModel;
  skills: SkillSnapshot[];
  documents: InstructionDocument[];
  tools: TaskTool[];
  source: {
    id: string;
    label: string;
    isSample: boolean;
    readOnlyAnalysis: boolean;
  };
  previousTaskId: string | null;
}
export interface TaskStep {
  id: string;
  title: string;
  detail: string;
  status: "running" | "completed" | "failed";
}
export interface TaskReference {
  id: string;
  title: string;
  startTime: number | null;
  endTime: number | null;
}
export interface TaskArtifact {
  id: string;
  title: string;
  content: string;
  format: "text" | "markdown";
}
export type CallStatus =
  | "waiting"
  | "approving"
  | "approved"
  | "denying"
  | "running"
  | "succeeded"
  | "failed"
  | "denied"
  | "unknown";
export interface TaskCall {
  id: string;
  tool: TaskTool;
  input: JsonValue;
  output: JsonValue;
  impact: "read" | "write" | "unknown" | "trading";
  impactDescription: string;
  status: CallStatus;
  requestedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: FailureCode | null;
}
export interface AgentTask {
  id: string;
  conversationId: string;
  retryOf: string | null;
  snapshot: TaskSnapshot;
  status: TaskStatus;
  createdAt: string;
  endedAt: string | null;
  body: string;
  steps: TaskStep[];
  calls: TaskCall[];
  references: TaskReference[];
  artifacts: TaskArtifact[];
  contents: AssistantContent[];
  error: FailureCode | null;
  controlError: FailureCode | null;
  lastSequence: number;
  eventIds: string[];
  pendingEvents: TaskEvent[];
}
export type TaskEventPayload =
  | { type: "started" }
  | { type: "step"; step: TaskStep }
  | { type: "text"; text: string }
  | { type: "content"; content: AssistantContent }
  | {
      type: "approval";
      callId: string;
      tool: Pick<TaskTool, "serviceId" | "toolId" | "version">;
      input: JsonValue;
      impact: TaskCall["impact"];
      impactDescription: string;
    }
  | { type: "call-started"; callId: string }
  | { type: "call-approved"; callId: string }
  | { type: "call-denied"; callId: string }
  | {
      type: "call-result";
      callId: string;
      output: JsonValue;
      error: FailureCode | null;
      durationMs: number;
    }
  | {
      type: "completed";
      references: TaskReference[];
      artifacts: TaskArtifact[];
    }
  | { type: "failed"; error: FailureCode }
  | { type: "stopped" };
export type TaskEvent = {
  taskId: string;
  eventId: string;
  sequence: number;
  at: string;
} & TaskEventPayload;
export interface TaskAdapter {
  queue?: {
    read(signal: AbortSignal): Promise<{
      conversations: ConversationDraft[];
      queues: Record<string, ConversationQueue>;
      taskIds: string[];
    }>;
    enqueue(
      id: string,
      conversationId: string,
      snapshot: TaskSnapshot,
      interrupt: boolean,
    ): Promise<void>;
    control(
      conversationId: string,
      revision: number,
      action: "pause" | "resume" | "remove" | "up" | "down",
      itemId?: string,
    ): Promise<void>;
  };
  toolServices?: GeneralToolServices;
  readMemory?(signal: AbortSignal): Promise<{ text: string; revision: string }>;
  saveMemory?(value: {
    text: string;
    revision: string;
  }): Promise<{ text: string; revision: string }>;
  info: TaskSnapshot["source"];
  builtInTools?: TaskTool[];
  canAutoApprove?(tool: TaskTool): boolean;
  validateSnapshot?(snapshot: TaskSnapshot): string;
  restore?(signal: AbortSignal): Promise<{
    conversations: ConversationDraft[];
    tasks: AgentTask[];
    contents?: AssistantContent[];
    skills?: SkillDefinition[];
  }>;
  saveSkill?(
    skill: Omit<SkillDefinition, "revision"> & { revision?: number },
  ): Promise<SkillDefinition>;
  deleteSkill?(id: string): Promise<void>;
  installOfficialSkill?(): Promise<SkillDefinition>;
  importSkillArchive?(file: File): Promise<SkillDefinition>;
  saveContent?(
    conversationId: string,
    id: string,
    expectedRevision: number,
    title: string,
    body: ContentBody,
  ): Promise<AssistantContent>;
  observe?(
    id: string,
    after: number,
    emit: (event: TaskEvent) => void,
    signal: AbortSignal,
  ): Promise<void>;
  read?(id: string, signal: AbortSignal): Promise<AgentTask>;
  updateConversation?(
    id: string,
    title: string,
    archived: boolean,
  ): Promise<void>;
  deleteConversation?(id: string): Promise<void>;
  start(
    task: Pick<AgentTask, "id" | "conversationId" | "retryOf" | "snapshot">,
    emit: (event: TaskEvent) => void,
    signal: AbortSignal,
  ): Promise<void>;
  stop(taskId: string): Promise<void>;
  decide(
    taskId: string,
    callId: string,
    decision: "approve" | "deny",
  ): Promise<void>;
}
export function taskActive(task: AgentTask) {
  return !["completed", "failed", "stopped"].includes(task.status);
}
export function sameTaskTool(
  a: Pick<TaskTool, "serviceId" | "toolId" | "version">,
  b: Pick<TaskTool, "serviceId" | "toolId" | "version">,
) {
  return (
    a.serviceId === b.serviceId &&
    a.toolId === b.toolId &&
    a.version === b.version
  );
}
export function createTask(
  conversationId: string,
  snapshot: TaskSnapshot,
  retryOf: string | null = null,
  id: string = crypto.randomUUID(),
  now = new Date().toISOString(),
): AgentTask {
  return {
    id,
    conversationId,
    retryOf,
    snapshot: structuredClone(snapshot),
    status: "queued",
    createdAt: now,
    endedAt: null,
    body: "",
    steps: [],
    calls: [],
    references: [],
    artifacts: [],
    contents: [],
    error: null,
    controlError: null,
    lastSequence: 0,
    eventIds: [],
    pendingEvents: [],
  };
}
export function finishTask(
  task: AgentTask,
  status: "completed" | "failed" | "stopped",
  at: string,
  error: FailureCode | null = null,
): AgentTask {
  return {
    ...task,
    status,
    endedAt: at,
    error,
    controlError: null,
    pendingEvents: [],
    calls: task.calls.map((call) =>
      ["waiting", "approving", "approved", "denying", "running"].includes(
        call.status,
      )
        ? { ...call, status: "unknown", finishedAt: at }
        : call,
    ),
  };
}
function applyOrderedEvent(task: AgentTask, event: TaskEvent): AgentTask {
  switch (event.type) {
    case "started":
      return task.status === "queued" ? { ...task, status: "running" } : task;
    case "step": {
      const previous = task.steps.find((step) => step.id === event.step.id);
      if (previous && previous.status !== "running") return task;
      return {
        ...task,
        steps: previous
          ? task.steps.map((step) =>
              step.id === event.step.id ? { ...event.step } : step,
            )
          : [...task.steps, { ...event.step }],
      };
    }
    case "text":
      return { ...task, body: task.body + event.text };
    case "content":
      return event.content.conversationId === task.conversationId
        ? { ...task, contents: mergeContent(task.contents, event.content) }
        : finishTask(task, "failed", event.at, "FORBIDDEN");
    case "call-approved":
      return updateTaskCalls(
        task,
        task.calls.map((call) =>
          call.id === event.callId &&
          ["waiting", "approving"].includes(call.status)
            ? { ...call, status: "approved" }
            : call,
        ),
      );
    case "approval": {
      if (
        task.status === "stopping" ||
        task.calls.some((call) => call.id === event.callId)
      )
        return task;
      const tool = task.snapshot.tools.find((tool) =>
        sameTaskTool(tool, event.tool),
      );
      if (!tool) return finishTask(task, "failed", event.at, "FORBIDDEN");
      return {
        ...task,
        status: "awaiting_approval",
        calls: [
          ...task.calls,
          {
            id: event.callId,
            tool: { ...tool },
            input: structuredClone(event.input),
            output: null,
            impact: event.impact,
            impactDescription: event.impactDescription,
            status: "waiting",
            requestedAt: event.at,
            finishedAt: null,
            durationMs: null,
            error: null,
          },
        ],
      };
    }
    case "call-started": {
      const call = task.calls.find((call) => call.id === event.callId);
      if (call && ["running", "succeeded", "failed"].includes(call.status))
        return task;
      if (!call || !["approving", "approved"].includes(call.status))
        return finishTask(task, "failed", event.at, "FORBIDDEN");
      return updateTaskCalls(
        task,
        task.calls.map((item) =>
          item.id === call.id ? { ...item, status: "running" } : item,
        ),
      );
    }
    case "call-denied":
      return updateTaskCalls(
        task,
        task.calls.map((call) =>
          call.id === event.callId &&
          ["waiting", "approving", "approved", "denying"].includes(call.status)
            ? { ...call, status: "denied", finishedAt: event.at }
            : call,
        ),
      );
    case "call-result": {
      const call = task.calls.find((call) => call.id === event.callId);
      if (call && ["succeeded", "failed"].includes(call.status)) return task;
      if (!call || !["running", "approved", "approving"].includes(call.status))
        return finishTask(task, "failed", event.at, "FORBIDDEN");
      return updateTaskCalls(
        task,
        task.calls.map((item) =>
          item.id === call.id
            ? {
                ...item,
                output: structuredClone(event.output),
                error: event.error,
                status: event.error ? "failed" : "succeeded",
                durationMs: event.durationMs,
                finishedAt: event.at,
              }
            : item,
        ),
      );
    }
    case "completed":
      if (
        task.calls.some((call) =>
          ["waiting", "approving", "approved", "denying", "running"].includes(
            call.status,
          ),
        )
      )
        return finishTask(task, "failed", event.at, "UNAVAILABLE");
      return {
        ...finishTask(task, "completed", event.at),
        references: structuredClone(event.references),
        artifacts: structuredClone(event.artifacts),
      };
    case "failed":
      return finishTask(task, "failed", event.at, event.error);
    case "stopped":
      return finishTask(task, "stopped", event.at);
  }
}
export function reduceTaskEvent(task: AgentTask, event: TaskEvent): AgentTask {
  // 学习入口：第 06 章。reducer 把事件转换成页面状态，不发请求、不执行工具。
  // 先检查归属和重复，再按 sequence 消费；迟到事件不能让已结束任务重新“运行中”。
  // stopped 可直接结束；其他乱序事件先暂存，等缺失序号补齐再处理。
  if (
    event.taskId !== task.id ||
    !taskActive(task) ||
    !event.eventId ||
    !Number.isSafeInteger(event.sequence) ||
    event.sequence <= task.lastSequence ||
    task.eventIds.includes(event.eventId) ||
    task.pendingEvents.some(
      (item) =>
        item.eventId === event.eventId || item.sequence === event.sequence,
    )
  )
    return task;
  if (event.type === "stopped")
    return finishTask(
      {
        ...task,
        lastSequence: event.sequence,
        eventIds: [...task.eventIds, event.eventId],
      },
      "stopped",
      event.at,
    );
  let next = {
    ...task,
    pendingEvents: [...task.pendingEvents, structuredClone(event)],
  };
  while (taskActive(next)) {
    const event = next.pendingEvents.find(
      (item) => item.sequence === next.lastSequence + 1,
    );
    if (!event) break;
    next = applyOrderedEvent(
      {
        ...next,
        lastSequence: event.sequence,
        eventIds: [...next.eventIds, event.eventId],
        pendingEvents: next.pendingEvents.filter((item) => item !== event),
      },
      event,
    );
  }
  return next;
}
export function updateTaskCalls(task: AgentTask, calls: TaskCall[]): AgentTask {
  return {
    ...task,
    calls,
    status:
      task.status === "stopping"
        ? "stopping"
        : calls.some((call) =>
              ["waiting", "approving", "denying"].includes(call.status),
            )
          ? "awaiting_approval"
          : "running",
  };
}
export function retryTaskAllowed(task: AgentTask) {
  return (
    task.status === "failed" &&
    task.snapshot.source.readOnlyAnalysis &&
    task.calls.every(
      (call) => call.impact === "read" && call.status !== "unknown",
    )
  );
}
export function referenceAvailable(task: AgentTask, reference: TaskReference) {
  const candles = task.snapshot.context?.candles;
  return (
    !!candles?.length &&
    reference.startTime !== null &&
    reference.endTime !== null &&
    reference.startTime <= reference.endTime &&
    candles.some((candle) => candle.time === reference.startTime) &&
    candles.some((candle) => candle.time === reference.endTime)
  );
}
