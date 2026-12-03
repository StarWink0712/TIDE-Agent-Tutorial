// 学习入口：第 02、06 章。这层翻译前端对象与 Python API 契约，页面不碰厂商 Key。
// 请求 -> taskRequest；回答 -> observe + parseAgentEvent；状态合并 -> model/tasks.ts。
// 新工具还要注册前端身份，不能只在 Python 加一个函数就认为整条链路接通。
import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import {
  failureMessages,
  ReadFailure,
  type FailureCode,
} from "../../../shared/lib/readResource";
import { createConversation } from "../model/workspace";
import {
  createTask,
  reduceTaskEvent,
  sameTaskTool,
  type AgentTask,
  type TaskAdapter,
  type TaskEvent,
  type TaskTool,
  type TaskSnapshot,
} from "../model/tasks";
import type { JsonValue } from "../../settings/model/mcpTools";
import { parseAgentContent, saveAgentContent } from "./content";
import {
  loadSkills,
  saveLibrarySkill,
  installOfficialSkill,
  importSkillArchive,
} from "./skills";
import { linkedContentSnapshot, type AssistantContent } from "../model/content";
import { generalToolServices } from "./generalTools";

const root = "/api/v1/agent";
const info = {
  id: "tide-agent",
  label: "Deep Agents",
  isSample: false,
  readOnlyAnalysis: true,
};
export const memoryTools: TaskTool[] = ["write_file", "edit_file"].map(
  (name) => ({
    serviceId: "tide-memory",
    serviceName: "对话记忆",
    toolId: name,
    name,
    version: "1",
    serviceRevision: 1,
    description: "修改本地长期记忆文件。",
  }),
);
const researchTools: TaskTool[] = [
  ["search_contracts", "查找合约与主力月份映射"],
  ["get_quotes", "读取报价快照"],
  ["get_bars", "读取 K 线样本"],
  ["get_indicator_catalog", "查询可用指标与参数"],
  ["query_indicators", "计算行情指标"],
  ["compare_contracts", "多合约对比"],
  ["calculate_spread", "同品种跨期价差"],
  ["get_term_structure", "查询期限结构"],
  ["get_settlements", "查询每日结算价"],
  ["get_member_ranking", "查询会员持仓排名"],
  ["get_trading_calendar", "查询交易日历"],
  ["download_research_data", "导出研究数据到对话文件"],
  ["run_research_script", "执行研究脚本并保存日志与结果文件"],
  ["read_content", "读取当前对话内容"],
  ["publish_content", "创建或更新内容工作区"],
].map(([name, description]) => ({
  serviceId: "tide-research",
  serviceName: "研究工具",
  toolId: name,
  name,
  version: "1",
  serviceRevision: 1,
  description,
}));
const generalTools: TaskTool[] = [
  ["web_search", "搜索互联网公开信息"],
  ["read_webpage", "读取公开网页正文"],
  ["list_workspace_files", "列出当前对话文件"],
  ["read_workspace_file", "读取当前对话文本文件"],
  ["write_workspace_file", "生成当前对话文件"],
  ["search_workspace_files", "搜索当前对话文件正文"],
  ["read_document", "读取 PDF、Word、Excel 和文本"],
  ["calculate", "数学表达式计算"],
  ["current_time", "日期与时区查询"],
  ["run_python", "本机 Python 数据分析"],
].map(([name, description]) => ({
  serviceId: "tide-tools",
  serviceName: "通用工具",
  toolId: name,
  name,
  version: "1",
  serviceRevision: 1,
  description,
}));
const builtInTools = [...memoryTools, ...researchTools, ...generalTools];
function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new ReadFailure("UNAVAILABLE");
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string") throw new ReadFailure("UNAVAILABLE");
  return value;
}
function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new ReadFailure("UNAVAILABLE");
  return value;
}
function json(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return value;
  if (Array.isArray(value)) return value.map(json);
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, json(item)]),
    );
  throw new ReadFailure("UNAVAILABLE");
}
function failure(value: unknown): FailureCode {
  const name = text(value);
  if (isFailure(name)) return name;
  throw new ReadFailure("UNAVAILABLE");
}
function isFailure(value: string): value is FailureCode {
  return Object.hasOwn(failureMessages, value);
}
export function parseAgentEvent(value: unknown): TaskEvent {
  const item = record(value),
    data = record(item.data);
  const base = {
    taskId: text(item.task_id),
    eventId: text(item.event_id),
    sequence: number(item.sequence),
    at: text(item.at),
  };
  switch (item.type) {
    case "started":
    case "stopped":
      return { ...base, type: item.type };
    case "text":
      return { ...base, type: "text", text: text(data.text) };
    case "content":
      return {
        ...base,
        type: "content",
        content: parseAgentContent(data.content),
      };
    case "completed":
      return { ...base, type: "completed", references: [], artifacts: [] };
    case "failed":
      return { ...base, type: "failed", error: failure(data.error) };
    case "approval": {
      const tool = builtInTools.find((tool) => tool.name === data.name);
      if (!tool) throw new ReadFailure("FORBIDDEN");
      return {
        ...base,
        type: "approval",
        callId: text(data.call_id),
        tool,
        input: json(data.input),
        impact:
          tool.serviceId === "tide-memory" ||
          [
            "publish_content",
            "write_workspace_file",
            "run_python",
            "download_research_data",
            "run_research_script",
          ].includes(tool.name)
            ? "write"
            : "read",
        impactDescription: tool.description,
      };
    }
    case "call-started":
    case "call-approved":
    case "call-denied":
      return { ...base, type: item.type, callId: text(data.call_id) };
    case "call-result":
      return {
        ...base,
        type: "call-result",
        callId: text(data.call_id),
        output: json(data.output),
        error: data.error === null ? null : failure(data.error),
        durationMs: number(data.duration_ms),
      };
    default:
      throw new ReadFailure("UNAVAILABLE");
  }
}
export function parseAgentTask(
  value: unknown,
  contents: AssistantContent[] = [],
): AgentTask {
  const item = record(value),
    request = record(item.request),
    provider = record(item.provider),
    config = record(provider.config);
  if (!Array.isArray(item.events)) throw new ReadFailure("UNAVAILABLE");
  let task = createTask(
    text(request.conversation_id),
    {
      question: text(request.question),
      context: null,
      contextText: text(request.context_text),
      content: request.content
        ? linkedContentSnapshot(contents, text(request.conversation_id), {
            id: text(record(request.content).id),
            revision: number(record(request.content).revision),
          })
        : null,
      model: {
        providerId: text(provider.id),
        providerName: text(provider.name),
        modelId: text(config.model_id),
        revision: number(provider.revision),
      },
      skills: Array.isArray(item.skills)
        ? item.skills.map((raw) => {
            const skill = record(raw);
            return {
              id: text(skill.id),
              name: text(skill.name),
              identifier: text(skill.identifier),
              revision: number(skill.revision),
              version: text(skill.version),
              commit: text(skill.commit),
            };
          })
        : [],
      documents: [],
      tools: builtInTools,
      source: info,
      previousTaskId: null,
    },
    null,
    text(request.id),
    text(item.created_at),
  );
  for (const event of item.events)
    task = reduceTaskEvent(task, parseAgentEvent(event));
  if (Array.isArray(item.pending)) {
    for (const raw of item.pending) {
      const call = record(raw);
      if (call.decision === "approve" || call.decision === "deny") {
        task = {
          ...task,
          calls: task.calls.map((item) =>
            item.id === call.id && item.status === "waiting"
              ? {
                  ...item,
                  status: call.decision === "approve" ? "approved" : "denied",
                }
              : item,
          ),
        };
      }
    }
  }
  return task;
}
// SSE 的网络 chunk 不一定是一条完整事件，必须缓存到空行分隔符再解析。
// after 记录已处理序号，重连只补后续事件；这不是重新启动后台任务。
async function observe(
  id: string,
  after: number,
  emit: (event: TaskEvent) => void,
  signal: AbortSignal,
) {
  let attempts = 0;
  while (!signal.aborted) {
    try {
      const response = await fetch(
        `${root}/tasks/${encodeURIComponent(id)}/events?after=${after}`,
        { signal, credentials: "same-origin" },
      );
      if (!response.ok || !response.body)
        throw new ReadFailure(
          response.status === 401 ? "AUTH_REQUIRED" : "DISCONNECTED",
        );
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          let index: number;
          while ((index = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            const payload = frame
              .split("\n")
              .filter((line) => line.startsWith("data: "))
              .map((line) => line.slice(6))
              .join("\n");
            if (!payload) continue;
            const event = parseAgentEvent(JSON.parse(payload));
            if (event.taskId !== id || event.sequence !== after + 1)
              throw new ReadFailure("UNAVAILABLE");
            emit(event);
            after = event.sequence;
            attempts = 0;
            if (["completed", "failed", "stopped"].includes(event.type)) return;
          }
        }
      } finally {
        await reader.cancel();
        reader.releaseLock();
      }
      throw new ReadFailure("DISCONNECTED");
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ReadFailure && error.code !== "DISCONNECTED")
        throw error;
      if (++attempts > 3) throw new ReadFailure("DISCONNECTED");
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", finish);
          resolve();
        };
        const timer = setTimeout(finish, attempts * 500);
        signal.addEventListener("abort", finish, { once: true });
      });
    }
  }
}
// Skill/内容只传 id 和版本，由服务端读取正文；行情快照作为本轮资料单独传入。
// 字段转换集中在此，前端不需要到处混用 camelCase 和 Python 的 snake_case。
function taskRequest(
  id: string,
  conversationId: string,
  snapshot: TaskSnapshot,
) {
  return {
    id,
    conversation_id: conversationId,
    question: snapshot.question,
    provider_id: snapshot.model.providerId,
    model_revision: snapshot.model.revision,
    skills: snapshot.skills.map(({ id, revision }) => ({ id, revision })),
    content: snapshot.content
      ? { id: snapshot.content.id, revision: snapshot.content.revision }
      : null,
    context_text: snapshot.context
      ? JSON.stringify(snapshot.context)
      : snapshot.contextText || "",
  };
}
function parseConversation(raw: unknown) {
  const item = record(raw);
  if (typeof item.archived !== "boolean") throw new ReadFailure("UNAVAILABLE");
  return {
    ...createConversation(text(item.id), text(item.created_at)),
    persisted: true,
    title: text(item.title),
    updatedAt: text(item.updated_at),
    archived: item.archived,
  };
}
export const localAgent: TaskAdapter = {
  queue: {
    async read(signal) {
      const value = record(await requestJson(`${root}/queue`, { signal }));
      if (!Array.isArray(value.conversations) || !Array.isArray(value.task_ids))
        throw new ReadFailure("UNAVAILABLE");
      return {
        conversations: value.conversations.map(parseConversation),
        taskIds: value.task_ids.map(text),
        queues: Object.fromEntries(
          value.conversations.map((raw) => {
            const item = record(raw);
            if (
              !Array.isArray(item.queue) ||
              typeof item.queue_paused !== "boolean"
            )
              throw new ReadFailure("UNAVAILABLE");
            return [
              text(item.id),
              {
                items: item.queue.map((entry) => {
                  const task = parseAgentTask(entry);
                  return {
                    id: task.id,
                    label: task.snapshot.question,
                    snapshot: task.snapshot,
                  };
                }),
                revision: number(item.queue_revision),
                paused: item.queue_paused,
                reason: text(item.queue_reason),
                afterTaskId:
                  item.queue_after_task_id === null
                    ? null
                    : text(item.queue_after_task_id),
                interruptTaskId:
                  item.interrupt_task_id === null
                    ? null
                    : text(item.interrupt_task_id),
              },
            ];
          }),
        ),
      };
    },
    async enqueue(id, conversationId, snapshot, interrupt) {
      await requestJson(`${root}/queue`, {
        method: "POST",
        body: JSON.stringify({
          request: taskRequest(id, conversationId, snapshot),
          interrupt,
        }),
      });
    },
    async control(id, revision, action, itemId) {
      await requestJson(
        `${root}/conversations/${encodeURIComponent(id)}/queue`,
        {
          method: "POST",
          body: JSON.stringify({
            expected_revision: revision,
            action,
            item_id: itemId ?? null,
          }),
        },
      );
    },
  },
  info,
  async readMemory(signal) {
    const value = record(await requestJson(`${root}/memory`, { signal }));
    return { text: text(value.text), revision: text(value.revision) };
  },
  async saveMemory(body) {
    const value = record(
      await requestJson(`${root}/memory`, {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    );
    return { text: text(value.text), revision: text(value.revision) };
  },
  builtInTools,
  toolServices: generalToolServices,
  canAutoApprove(tool) {
    return builtInTools.some(
      (known) =>
        sameTaskTool(known, tool) &&
        known.serviceRevision === tool.serviceRevision,
    );
  },
  saveContent: saveAgentContent,
  saveSkill: saveLibrarySkill,
  installOfficialSkill,
  importSkillArchive,
  async deleteSkill(id) {
    await requestJson(`${root}/skills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
  observe,
  validateSnapshot(snapshot) {
    // 有配置界面不等于运行端已接入。当前服务支持内置工具和 Skill，
    // 外部 MCP、任意指令文档尚不能通过这条执行链路使用。
    if (
      snapshot.documents.length ||
      snapshot.tools.some(
        (tool) =>
          !builtInTools.some(
            (known) =>
              known.serviceId === tool.serviceId &&
              known.toolId === tool.toolId,
          ),
      )
    )
      return "本轮请先取消指令文档或外部 MCP 选择。";
    if (snapshot.context && JSON.stringify(snapshot.context).length > 32000)
      return "行情上下文过大，请缩小分析范围。";
    return "";
  },
  async start(task, emit, signal) {
    // POST 断网时服务端可能已创建任务，所以先按原 id 查询，不盲目再发一遍。
    // 拿到任务后订阅事件，HTTP 创建成功不代表模型已经回答完成。
    try {
      await requestJson(`${root}/tasks`, {
        method: "POST",
        signal,
        body: JSON.stringify(
          taskRequest(task.id, task.conversationId, task.snapshot),
        ),
      });
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        (error.status !== 0 && error.status < 500)
      )
        throw error;
      await requestJson(`${root}/tasks/${encodeURIComponent(task.id)}`, {
        signal,
      });
    }
    await observe(task.id, 0, emit, signal);
  },
  async read(id, signal) {
    const item = record(
      await requestJson(`${root}/tasks/${encodeURIComponent(id)}`, { signal }),
    );
    const request = record(item.request);
    const contents = request.content
      ? [
          parseAgentContent(
            await requestJson(
              `${root}/conversations/${encodeURIComponent(text(request.conversation_id))}/contents/${encodeURIComponent(text(record(request.content).id))}`,
              { signal },
            ),
          ),
        ]
      : [];
    return parseAgentTask(item, contents);
  },
  async stop(id) {
    await requestJson(`${root}/tasks/${encodeURIComponent(id)}/stop`, {
      method: "POST",
    });
  },
  async decide(id, callId, decision) {
    await requestJson(`${root}/tasks/${encodeURIComponent(id)}/decisions`, {
      method: "POST",
      body: JSON.stringify({ call_id: callId, decision }),
    });
  },
  async restore(signal) {
    const value = record(await requestJson(`${root}/history`, { signal }));
    if (!Array.isArray(value.tasks) || !Array.isArray(value.conversations))
      throw new ReadFailure("UNAVAILABLE");
    if (!Array.isArray(value.contents)) throw new ReadFailure("UNAVAILABLE");
    const contents = value.contents.map(parseAgentContent);
    return {
      tasks: value.tasks.map((item) => parseAgentTask(item, contents)),
      contents,
      skills: await loadSkills(signal),
      conversations: value.conversations.map(parseConversation),
    };
  },
  async updateConversation(id, title, archived) {
    await requestJson(`${root}/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ title, archived }),
    });
  },
  async deleteConversation(id) {
    await requestJson(`${root}/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};
