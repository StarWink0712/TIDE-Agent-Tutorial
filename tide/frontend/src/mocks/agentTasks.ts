import type {
  AgentTask,
  TaskAdapter,
  TaskEventPayload,
} from "../features/assistant/model/tasks";
import type { TaskEvent } from "../features/assistant/model/tasks";
import { mockMarketData } from "./marketDataSource";
import { mockResearchSource } from "./researchSource";
import { captureResearchContext } from "../features/assistant/model/research";
import type { ProviderConfig } from "../features/settings/model/types";
import type { McpService } from "../features/settings/model/mcp";
import type { SkillDefinition } from "../features/assistant/model/types";
import type { ConnectionProbe } from "../features/settings/model/ConnectionContext";
import { sampleMcpLoader } from "./skillMcp";

export type TaskScenario = "complete" | "approval" | "failure" | "running";
export function createTaskPreview(initialScenario: TaskScenario = "complete") {
  let scenario = initialScenario;
  const sessions = new Map<
    string,
    {
      emit(payload: TaskEventPayload): void;
      schedule(callback: () => void, delay: number): void;
      finish(): void;
      timers: Set<ReturnType<typeof setTimeout>>;
    }
  >();
  const adapter: TaskAdapter = {
    info: {
      id: "task-preview",
      label: "任务交互样例",
      isSample: true,
      readOnlyAnalysis: true,
    },
    async start(task, onEvent, signal) {
      let sequence = 0;
      const timers = new Set<ReturnType<typeof setTimeout>>();
      const emit = (payload: TaskEventPayload) => {
        if (!signal.aborted)
          onEvent({
            ...payload,
            taskId: task.id,
            eventId: `${task.id}:${++sequence}`,
            sequence,
            at: new Date().toISOString(),
          });
      };
      const schedule = (callback: () => void, delay: number) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (!signal.aborted) callback();
        }, delay);
        timers.add(timer);
      };
      const report = task.snapshot.context
        ? mockResearchSource.analyze(task.snapshot.context)
        : null;
      const body =
        report?.summary ||
        "本次没有附带行情样本。可以添加合约与时间范围，再核对价格、成交量和持仓变化。";
      const finish = () => {
        emit({
          type: "step",
          step: {
            id: "summary",
            title: "整理研究结果",
            detail: "使用当前任务固定的输入整理结果。",
            status: "completed",
          },
        });
        emit({ type: "text", text: body });
        emit({
          type: "completed",
          references:
            report?.evidence.map(({ id, title, startTime, endTime }) => ({
              id,
              title,
              startTime,
              endTime,
            })) || [],
          artifacts: [
            {
              id: "note",
              title: "研究摘要",
              format: "text",
              content: `${body}\n\n${report?.missing || "未附带行情数据。"}`,
            },
          ],
        });
      };
      sessions.set(task.id, { emit, schedule, finish, timers });
      signal.addEventListener(
        "abort",
        () => {
          timers.forEach(clearTimeout);
          sessions.delete(task.id);
        },
        { once: true },
      );
      schedule(() => {
        emit({ type: "started" });
        emit({
          type: "step",
          step: {
            id: "context",
            title: "读取任务上下文",
            detail: `问题、模型配置和 ${task.snapshot.context?.candles.length || 0} 根行情样本已固定。`,
            status: "completed",
          },
        });
      }, 250);
      const runScenario =
        task.retryOf && scenario === "failure" ? "complete" : scenario;
      schedule(() => {
        if (runScenario === "approval") {
          const tool = task.snapshot.tools[0];
          if (!tool) {
            emit({ type: "failed", error: "UNAVAILABLE" });
            return;
          }
          emit({
            type: "approval",
            callId: "lookup",
            tool,
            input: { query: task.snapshot.question, limit: 3 },
            impact: "read",
            impactDescription: "读取资料摘要，不修改账户、订单或外部文件。",
          });
        } else if (runScenario === "failure") {
          emit({
            type: "step",
            step: {
              id: "read",
              title: "读取分析资料",
              detail: "数据读取中断。",
              status: "failed",
            },
          });
          emit({ type: "failed", error: "DISCONNECTED" });
        } else {
          emit({
            type: "step",
            step: {
              id: "summary",
              title: "整理研究结果",
              detail: "读取当前任务的行情样本。",
              status: "running",
            },
          });
          if (runScenario === "complete") schedule(finish, 650);
        }
      }, 700);
    },
    async stop(id) {
      const session = sessions.get(id);
      if (!session) return;
      session.timers.forEach(clearTimeout);
      session.timers.clear();
      session.schedule(() => session.emit({ type: "stopped" }), 500);
    },
    async decide(id, callId, decision) {
      const session = sessions.get(id);
      if (!session) return;
      if (decision === "deny") {
        session.emit({ type: "call-denied", callId });
        session.schedule(
          () => session.emit({ type: "failed", error: "FORBIDDEN" }),
          150,
        );
      } else {
        session.emit({ type: "call-started", callId });
        session.schedule(() => {
          session.emit({
            type: "call-result",
            callId,
            output: { items: [{ source: "输入的行情快照", status: "已读取" }] },
            durationMs: 350,
            error: null,
          });
          session.finish();
        }, 350);
      }
    },
  };
  const config: ProviderConfig = {
    endpoint: "https://example.com/preview",
    apiKey: "",
    modelId: "task-preview",
    protocol: "OpenAI 兼容",
    enabled: true,
  };
  const service: McpService = {
    id: "task-preview-mcp",
    name: "资料服务样例",
    url: "https://example.com/mcp",
    auth: "none",
    token: "",
    enabled: true,
  };
  const skill: SkillDefinition = {
    id: "task-preview-skill",
    name: "资料核对",
    identifier: "source-check",
    description: "核对来源与缺失信息。",
    instructions: "核对所提供资料的来源和时间。",
    revision: 1,
    source: { kind: "created" },
    enabled: true,
  };
  const contract = mockMarketData.contracts[0];
  const probe: ConnectionProbe = async () => {};
  return {
    adapter,
    probe,
    loader: sampleMcpLoader,
    config,
    service,
    skill,
    context: captureResearchContext(
      contract,
      "日K",
      mockMarketData.getCandles(contract, "日K"),
      20,
    ),
    setScenario: (next: TaskScenario) => {
      scenario = next;
    },
  };
}
export function taskFixtureSnapshot(): AgentTask["snapshot"] {
  const preview = createTaskPreview();
  return {
    question: "核对这个区间",
    context: preview.context,
    model: {
      providerId: "custom",
      providerName: "自定义服务",
      modelId: "task-preview",
      revision: 1,
    },
    skills: [],
    documents: [],
    tools: [
      {
        serviceId: preview.service.id,
        serviceName: preview.service.name,
        toolId: "search",
        name: "检索资料",
        version: "2026-11",
        serviceRevision: 1,
        description: "读取资料",
      },
    ],
    source: preview.adapter.info,
    previousTaskId: null,
  };
}

export function createControlledTaskAdapter() {
  const requests: {
    task: Parameters<TaskAdapter["start"]>[0];
    emit: (event: TaskEvent) => void;
    signal: AbortSignal;
    sequence: number;
  }[] = [];
  const stops: string[] = [];
  const decisions: {
    taskId: string;
    callId: string;
    decision: "approve" | "deny";
  }[] = [];
  const adapter: TaskAdapter = {
    info: {
      id: "controlled-task",
      label: "任务测试样例",
      isSample: true,
      readOnlyAnalysis: true,
    },
    async start(task, emit, signal) {
      requests.push({ task, emit, signal, sequence: 0 });
    },
    async stop(taskId) {
      stops.push(taskId);
    },
    async decide(taskId, callId, decision) {
      decisions.push({ taskId, callId, decision });
    },
  };
  const emit = (id: string, payload: TaskEventPayload, sequence?: number) => {
    const request = requests.find((item) => item.task.id === id);
    if (!request) throw new Error("Unknown test task");
    const next = sequence ?? request.sequence + 1;
    request.sequence = Math.max(request.sequence, next);
    request.emit({
      ...payload,
      taskId: id,
      sequence: next,
      eventId: `${id}:${next}`,
      at: "2026-12-01T12:00:00+08:00",
    });
  };
  return { adapter, requests, stops, decisions, emit };
}
