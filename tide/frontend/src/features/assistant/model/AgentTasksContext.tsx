// 学习入口：第 02、06、07 章。把输入框、任务状态和内容工作区连接起来的前端控制器。
// 向下通过 TaskAdapter 访问服务，向上给组件提供 start/stop/queue 等操作。
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useEffectEvent,
  type PropsWithChildren,
} from "react";
import { useAgentWorkspace } from "./AgentWorkspaceContext";
import {
  emptyContentView,
  latestContent,
  linkedContentSnapshot,
  mergeContent,
  openContent,
} from "./content";
import {
  applySkill,
  isSelectableSkill,
  removeSkill,
  saveSkill,
  updateConversation,
} from "./workspace";
import type { SkillDefinition } from "./types";
import { skillSnapshot } from "./skillDetails";
import {
  createTask,
  finishTask,
  reduceTaskEvent,
  retryTaskAllowed,
  resolveTaskModel,
  sameTaskTool,
  taskActive,
  updateTaskCalls,
  type AgentTask,
  type TaskAdapter,
  type TaskCall,
  type TaskEvent,
  type TaskModel,
  type TaskSnapshot,
  type TaskTool,
} from "./tasks";
import { safeFailure } from "../../../shared/lib/readResource";
import { ApiError } from "../../../shared/api/http";
import type { ResearchContext } from "./research";
import { createConversation } from "./workspace";
import { useTaskQueue } from "./useTaskQueue";
import { useRemoteTaskQueue } from "./useRemoteTaskQueue";

export interface TaskEnvironment {
  modelsError?: string;
  modelsLoading?: boolean;
  refreshModels?(): Promise<void>;
  models: (TaskModel & { available: boolean })[];
  defaultModelId: string | null;
  connected: boolean;
  contracts: { id: string; name: string; code: string }[];
  researchCommands: { id: string; title: string; href: string }[];
  loadContext(
    symbol: string,
    period: string,
    signal: AbortSignal,
  ): Promise<ResearchContext | null>;
  toolsForConversation(id: string): TaskTool[];
  toolBlockReason(task: AgentTask, call: TaskCall): string;
  sanitizeEvent(event: TaskEvent): TaskEvent;
}
function useTaskController(
  environment: TaskEnvironment,
  adapter?: TaskAdapter,
) {
  const { workspace, setWorkspace } = useAgentWorkspace();
  const [hydrated, setHydrated] = useState(!adapter?.restore);
  const [restoreError, setRestoreError] = useState("");
  const streams = useRef(
    // 保存的是浏览器订阅连接，不是后端的执行协程。关闭连接只停止接收，
    // 真正停止计算还要调用 adapter.stop，让服务端取消对应任务。
    new Map<string, { controller: AbortController; adapter: TaskAdapter }>(),
  );
  const sending = useRef(new Set<string>());
  const controls = useRef(new Set<string>());
  const updateTask = (id: string, update: (task: AgentTask) => AgentTask) =>
    setWorkspace((current) => {
      const previous = current.tasks.find((task) => task.id === id);
      if (!previous) return current;
      const task = update(previous);
      let next = {
        ...current,
        tasks: current.tasks.map((item) => (item.id === id ? task : item)),
      };
      // content 事件已经由 reducer 放进 task；合并版本并打开右侧标签页。
      // 所以右侧看板来自服务端已保存的结构化产物，不靠从回答正文中猜测代码块。
      for (const content of task.contents) {
        const contents = mergeContent(next.contents, content);
        if (contents === next.contents) continue;
        next = { ...next, contents };
        const conversation = next.conversations.find(
          (item) => item.id === task.conversationId,
        );
        if (conversation)
          next = updateConversation(next, conversation.id, {
            contentView: openContent(
              conversation.contentView ?? emptyContentView,
              content.id,
            ),
            linkedContent: {
              id: content.id,
              revision: latestContent(content).revision,
            },
          });
      }
      return next;
    });
  const restoreSession = useEffectEvent(
    // 先读本地服务持久化的历史，再给未结束任务续订事件流。
    // 页面刷新不是重新发问题，否则会重复模型调用和工具操作。
    async (source: TaskAdapter, controller: AbortController) => {
      if (!source.restore) return;
      try {
        const restored = await source.restore(controller.signal);
        if (controller.signal.aborted) return;
        setWorkspace((current) => {
          const conversations = [
            ...restored.conversations,
            ...current.conversations.filter(
              (item) =>
                !restored.conversations.some((saved) => saved.id === item.id) &&
                (item.draft ||
                  item.research ||
                  current.contents.some(
                    (content) => content.conversationId === item.id,
                  )),
            ),
          ];
          if (!conversations.length)
            conversations.push(
              current.conversations[0] || createConversation(),
            );
          return {
            ...current,
            conversations,
            tasks: restored.tasks,
            skills: restored.skills ?? current.skills,
            contents: (restored.contents || []).reduce(
              mergeContent,
              current.contents,
            ),
            activeConversationId: conversations.some(
              (item) => item.id === current.activeConversationId,
            )
              ? current.activeConversationId
              : conversations[0].id,
          };
        });
        setHydrated(true);
        setRestoreError("");
        for (const task of restored.tasks.filter(taskActive)) {
          const stream = new AbortController();
          controller.signal.addEventListener("abort", () => stream.abort(), {
            once: true,
          });
          streams.current.set(task.id, { controller: stream, adapter: source });
          void source
            .observe?.(
              task.id,
              task.lastSequence,
              (event) => {
                if (!stream.signal.aborted)
                  updateTask(task.id, (current) =>
                    reduceTaskEvent(current, environment.sanitizeEvent(event)),
                  );
              },
              stream.signal,
            )
            .catch((error) => {
              if (!stream.signal.aborted)
                updateTask(task.id, (current) => ({
                  ...current,
                  controlError: safeFailure(error),
                }));
            });
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setRestoreError(
            error instanceof Error ? error.message : "无法恢复对话。",
          );
      }
    },
  );
  useEffect(() => {
    const controller = new AbortController();
    if (adapter?.restore) void restoreSession(adapter, controller);
    return () => controller.abort();
  }, [adapter]);
  useEffect(() => {
    for (const [id, stream] of streams.current) {
      const task = workspace.tasks.find((task) => task.id === id);
      if (!task || !taskActive(task)) {
        stream.controller.abort();
        streams.current.delete(id);
      }
    }
    for (const id of sending.current)
      if (
        !workspace.tasks.some(
          (task) => task.conversationId === id && taskActive(task),
        )
      )
        sending.current.delete(id);
  }, [workspace.tasks]);
  useEffect(() => {
    const activeStreams = streams.current;
    return () => {
      activeStreams.forEach(({ controller }) => controller.abort());
      activeStreams.clear();
    };
  }, []);
  // 一次发送绑定一个快照：问题、模型版本、Skill、行情范围和引用内容版本。
  // structuredClone 断开与可编辑页面状态的引用，提交以后不会跟着输入框一起变化。
  const preparedSnapshot = (
    conversationId: string,
    retryOf?: string,
  ): TaskSnapshot | null => {
    const conversation = workspace.conversations.find(
      (item) => item.id === conversationId,
    );
    if (!conversation) return null;
    const retry = retryOf
      ? workspace.tasks.find(
          (task) =>
            task.id === retryOf && task.conversationId === conversationId,
        )
      : undefined;
    if (retryOf && (!retry || !retryTaskAllowed(retry))) return null;
    const model = resolveTaskModel(
      environment.models,
      conversation.taskModelId ?? environment.defaultModelId,
    );
    if (!model || !adapter) return null;
    return structuredClone({
      content: retry
        ? retry.snapshot.content
        : linkedContentSnapshot(
            workspace.contents,
            conversationId,
            conversation.linkedContent,
          ),
      question: (retry ? retry.snapshot.question : conversation.draft).trim(),
      context: retry
        ? retry.snapshot.context
        : conversation.taskContext === undefined
          ? conversation.research?.context || null
          : conversation.taskContext,
      model: {
        providerId: model.providerId,
        providerName: model.providerName,
        modelId: model.modelId,
        revision: model.revision,
      },
      skills: workspace.skills
        .filter(
          (skill) =>
            conversation.skillIds.includes(skill.id) &&
            isSelectableSkill(skill),
        )
        .map(skillSnapshot),
      documents: workspace.documents.filter(
        (document) =>
          document.enabled && conversation.documentIds.includes(document.id),
      ),
      tools: environment.toolsForConversation(conversationId),
      source: adapter.info,
      previousTaskId: retry
        ? retry.snapshot.previousTaskId
        : workspace.tasks
            .filter((task) => task.conversationId === conversationId)
            .at(-1)?.id || null,
    });
  };
  const startBlockReason = (
    conversationId: string,
    snapshot: TaskSnapshot | null,
    allowPending = false,
  ) => {
    if (!adapter) return "任务服务未连接";
    if (!hydrated) return restoreError || "正在读取对话记录";
    if (!environment.connected) return "业务服务未连接";
    if (
      !allowPending &&
      workspace.tasks.some(
        (task) => task.conversationId === conversationId && taskActive(task),
      )
    )
      return "当前对话已有运行任务";
    if (!snapshot) return "请选择模型服务";
    const adapterReason = adapter.validateSnapshot?.(snapshot);
    if (adapterReason) return adapterReason;
    if (!snapshot.question || snapshot.question.length > 6000)
      return "请输入 1–6,000 字的问题";
    if (snapshot.context && !snapshot.context.candles.length)
      return "行情样本为空，请调整范围";
    const model = environment.models.find(
      (item) => item.providerId === snapshot.model.providerId,
    );
    if (!model?.available) return "模型服务未连接";
    if (
      model.revision !== snapshot.model.revision ||
      model.modelId !== snapshot.model.modelId ||
      snapshot.source.id !== adapter.info.id
    )
      return "配置已变化，请重新确认";
    if (
      snapshot.skills.some(
        (selected) =>
          !workspace.skills.some(
            (skill) =>
              skill.id === selected.id &&
              skill.revision === selected.revision &&
              isSelectableSkill(skill),
          ),
      )
    )
      return "Skill 已变化，请重新确认";
    const tools = environment.toolsForConversation(conversationId);
    if (
      snapshot.documents.some(
        (selected) =>
          !workspace.documents.some(
            (document) =>
              document.id === selected.id &&
              document.revision === selected.revision &&
              document.enabled,
          ),
      )
    )
      return "指令文档已变化，请重新确认";
    if (
      snapshot.tools.some(
        (selected) =>
          !tools.some(
            (tool) =>
              sameTaskTool(tool, selected) &&
              tool.serviceRevision === selected.serviceRevision,
          ),
      )
    )
      return "工具授权已变化，请重新确认";
    return "";
  };
  const start = (
    conversationId: string,
    snapshot: TaskSnapshot,
    retryOf: string | null = null,
    preserveDraft = false,
  ) => {
    const conversation = workspace.conversations.find(
      (item) => item.id === conversationId,
    );
    const retry = retryOf
      ? workspace.tasks.find((task) => task.id === retryOf)
      : null;
    if (
      !adapter ||
      !conversation ||
      startBlockReason(conversationId, snapshot) ||
      sending.current.has(conversationId) ||
      (retryOf &&
        (!retry ||
          retry.conversationId !== conversationId ||
          !retryTaskAllowed(retry)))
    )
      return null;
    const task = createTask(conversationId, snapshot, retryOf);
    const controller = new AbortController();
    sending.current.add(conversationId);
    streams.current.set(task.id, { controller, adapter });
    setWorkspace((current) => ({
      ...updateConversation(current, conversationId, {
        draft: retryOf || preserveDraft ? conversation.draft : "",
        taskTitle:
          conversation.taskTitle ||
          snapshot.question.split("\n")[0].slice(0, 40),
        activeTaskId: task.id,
      }),
      tasks: [...current.tasks, task],
    }));
    const emit = (event: TaskEvent) => {
      if (controller.signal.aborted || event.taskId !== task.id) return;
      const safeEvent = environment.sanitizeEvent(event);
      updateTask(task.id, (current) => reduceTaskEvent(current, safeEvent));
    };
    void (async () => {
      try {
        await adapter.start(
          {
            id: task.id,
            conversationId,
            retryOf,
            snapshot: structuredClone(snapshot),
          },
          emit,
          controller.signal,
        );
      } catch (error) {
        if (!controller.signal.aborted)
          updateTask(task.id, (current) =>
            adapter.observe &&
            !(
              error instanceof ApiError &&
              error.status >= 400 &&
              error.status < 500
            ) &&
            taskActive(current)
              ? { ...current, controlError: safeFailure(error) }
              : taskActive(current)
                ? finishTask(
                    current,
                    "failed",
                    new Date().toISOString(),
                    safeFailure(error),
                  )
                : current,
          );
      }
    })();
    return task.id;
  };
  const reconnect = async (id: string) => {
    if (!adapter?.read || !adapter.observe) return;
    streams.current.get(id)?.controller.abort();
    const controller = new AbortController();
    streams.current.set(id, { controller, adapter });
    try {
      const current = await adapter.read(id, controller.signal);
      if (controller.signal.aborted) return;
      updateTask(id, () => current);
      if (taskActive(current))
        void adapter
          .observe(
            id,
            current.lastSequence,
            (event) => {
              if (!controller.signal.aborted)
                updateTask(id, (task) =>
                  reduceTaskEvent(task, environment.sanitizeEvent(event)),
                );
            },
            controller.signal,
          )
          .catch((error) => {
            if (!controller.signal.aborted)
              updateTask(id, (task) => ({
                ...task,
                controlError: safeFailure(error),
              }));
          });
    } catch (error) {
      if (!controller.signal.aborted)
        updateTask(id, (task) => ({
          ...task,
          controlError: safeFailure(error),
        }));
    }
  };
  const stop = async (id: string) => {
    const task = workspace.tasks.find((task) => task.id === id);
    const stream = streams.current.get(id);
    const key = `stop:${id}`;
    if (
      !task ||
      !taskActive(task) ||
      !stream ||
      controls.current.has(key) ||
      (task.status === "stopping" && !task.controlError)
    )
      return;
    controls.current.add(key);
    updateTask(id, (current) => ({
      ...current,
      status: "stopping",
      controlError: null,
    }));
    try {
      await stream.adapter.stop(id);
      if (stream.adapter.read) await reconnect(id);
    } catch (error) {
      updateTask(id, (current) =>
        taskActive(current)
          ? { ...current, controlError: safeFailure(error) }
          : current,
      );
    } finally {
      controls.current.delete(key);
    }
  };
  const approvalBlockReason = (task: AgentTask, call: TaskCall) => {
    if (!taskActive(task) || task.status === "stopping")
      return "任务不再接受授权";
    if (call.status !== "waiting") return "本次确认已提交";
    if (call.impact === "trading") return "交易操作不可授权";
    return environment.toolBlockReason(task, call);
  };
  const automaticallyApproves = (task: AgentTask, call: TaskCall) =>
    task.snapshot.source.id === adapter?.info.id &&
    !!adapter?.canAutoApprove?.(call.tool) &&
    call.impact !== "trading" &&
    !environment.toolBlockReason(task, call);
  const decide = async (
    id: string,
    callId: string,
    decision: "approve" | "deny",
  ) => {
    const task = workspace.tasks.find((task) => task.id === id);
    const call = task?.calls.find((call) => call.id === callId);
    const stream = streams.current.get(id);
    const key = `call:${id}:${callId}`;
    if (
      !task ||
      !call ||
      !stream ||
      !taskActive(task) ||
      task.status === "stopping" ||
      call.status !== "waiting" ||
      controls.current.has(key) ||
      (decision === "approve" && approvalBlockReason(task, call))
    )
      return;
    controls.current.add(key);
    const pendingStatus = decision === "approve" ? "approving" : "denying";
    updateTask(id, (current) => ({
      ...current,
      controlError: null,
      calls: current.calls.map((call) =>
        call.id === callId ? { ...call, status: pendingStatus } : call,
      ),
    }));
    try {
      await stream.adapter.decide(id, callId, decision);
      if (stream.adapter.read) {
        await reconnect(id);
        return;
      }
      updateTask(id, (current) => {
        if (!taskActive(current)) return current;
        const calls = current.calls.map((call): TaskCall =>
          call.id === callId && call.status === pendingStatus
            ? {
                ...call,
                status: decision === "approve" ? "approved" : "denied",
                finishedAt:
                  decision === "deny" ? new Date().toISOString() : null,
              }
            : call,
        );
        return updateTaskCalls(current, calls);
      });
    } catch (error) {
      updateTask(id, (current) =>
        taskActive(current)
          ? {
              ...current,
              controlError: safeFailure(error),
              calls: current.calls.map((call) =>
                call.id === callId && call.status === pendingStatus
                  ? { ...call, status: "waiting" }
                  : call,
              ),
            }
          : current,
      );
    } finally {
      controls.current.delete(key);
    }
  };
  const approvePendingTools = useEffectEvent(() => {
    if (!hydrated || adapter?.queue) return;
    for (const task of workspace.tasks) {
      if (
        task.status !== "awaiting_approval" ||
        task.controlError ||
        task.calls.some((call) =>
          ["approving", "denying"].includes(call.status),
        )
      )
        continue;
      const call = task.calls.find(
        (call) =>
          call.status === "waiting" && automaticallyApproves(task, call),
      );
      if (call) void decide(task.id, call.id, "approve");
    }
  });
  useEffect(() => {
    approvePendingTools();
  }, [workspace.tasks, hydrated]);
  const installOfficial = adapter?.installOfficialSkill;
  const importArchive = adapter?.importSkillArchive;
  const localQueue = useTaskQueue({
    tasks: workspace.tasks,
    conversationIds: workspace.conversations.map(
      (conversation) => conversation.id,
    ),
    available: !!adapter && hydrated && !adapter.queue,
    blockReason: startBlockReason,
    start: (id, snapshot) => start(id, snapshot, null, true),
    stop,
    clearDraft: (id) =>
      setWorkspace((current) => updateConversation(current, id, { draft: "" })),
  });
  const remoteQueue = useRemoteTaskQueue({
    source: adapter?.queue,
    available: !!adapter && hydrated,
    blockReason: startBlockReason,
    clearDraft(id, submitted) {
      setWorkspace((current) =>
        current.conversations.find((item) => item.id === id)?.draft.trim() ===
        submitted.trim()
          ? updateConversation(current, id, { draft: "" })
          : current,
      );
    },
    async receive(state, signal) {
      if (!adapter?.read) return;
      const read = adapter.read;
      const missing = state.taskIds.filter(
        (id) => !workspace.tasks.some((task) => task.id === id),
      );
      const discovered = await Promise.all(
        missing.map((id) => read(id, signal)),
      );
      if (signal.aborted) return;
      setWorkspace((current) => ({
        ...current,
        conversations: [
          ...current.conversations.map((item) =>
            state.conversations.some((saved) => saved.id === item.id)
              ? {
                  ...item,
                  persisted: true,
                  activeTaskId:
                    discovered
                      .filter((task) => task.conversationId === item.id)
                      .at(-1)?.id ?? item.activeTaskId,
                }
              : item,
          ),
          ...state.conversations.filter(
            (saved) =>
              !current.conversations.some((item) => item.id === saved.id),
          ),
        ],
        tasks: [
          ...current.tasks,
          ...discovered.filter(
            (task) => !current.tasks.some((item) => item.id === task.id),
          ),
        ],
        contents: discovered
          .flatMap((task) => task.contents)
          .reduce(mergeContent, current.contents),
      }));
    },
  });
  const connectDiscovered = useEffectEvent(() => {
    if (!adapter?.queue || !adapter.observe) return;
    for (const task of workspace.tasks.filter(taskActive)) {
      if (streams.current.has(task.id)) continue;
      const controller = new AbortController();
      streams.current.set(task.id, { controller, adapter });
      void adapter
        .observe(
          task.id,
          task.lastSequence,
          (event) => {
            if (!controller.signal.aborted)
              updateTask(task.id, (current) =>
                reduceTaskEvent(current, environment.sanitizeEvent(event)),
              );
          },
          controller.signal,
        )
        .catch((error) => {
          if (!controller.signal.aborted)
            updateTask(task.id, (current) => ({
              ...current,
              controlError: safeFailure(error),
            }));
        });
    }
  });
  useEffect(() => {
    connectDiscovered();
  }, [workspace.tasks]);
  const queue = adapter?.queue
    ? { ...remoteQueue, persisted: true }
    : { ...localQueue, busy: false, error: "", persisted: false };
  return {
    queue,
    environment,
    available: !!adapter && hydrated,
    restoreError,
    reconnect,
    updateRemoteConversation: adapter?.updateConversation,
    deleteRemoteConversation: adapter?.deleteConversation,
    saveRemoteContent: adapter?.saveContent,
    async saveLibrarySkill(
      skill: Omit<SkillDefinition, "revision"> & { revision?: number },
    ) {
      if (!adapter?.saveSkill) {
        setWorkspace((current) => saveSkill(current, skill));
        return;
      }
      const saved = await adapter.saveSkill(skill);
      setWorkspace((current) => applySkill(current, saved));
    },
    async deleteLibrarySkill(id: string) {
      if (workspace.skills.some((skill) => skill.id === id && skill.persisted))
        await adapter?.deleteSkill?.(id);
      setWorkspace((current) => removeSkill(current, id));
    },
    installOfficialSkill: installOfficial
      ? async () => {
          const saved = await installOfficial();
          setWorkspace((current) => applySkill(current, saved));
        }
      : undefined,
    importSkillArchive: importArchive
      ? async (file: File) => {
          const saved = await importArchive(file);
          setWorkspace((current) => applySkill(current, saved));
        }
      : undefined,
    source: adapter?.info,
    toolServices: adapter?.toolServices,
    readMemory: adapter?.readMemory,
    saveMemory: adapter?.saveMemory,
    preparedSnapshot,
    startBlockReason,
    start,
    stop,
    decide,
    approvalBlockReason,
    automaticallyApproves,
  };
}
const AgentTasksContext = createContext<ReturnType<
  typeof useTaskController
> | null>(null);
export function AgentTasksProvider({
  environment,
  adapter,
  children,
}: PropsWithChildren<{ environment: TaskEnvironment; adapter?: TaskAdapter }>) {
  const value = useTaskController(environment, adapter);
  return <AgentTasksContext value={value}>{children}</AgentTasksContext>;
}
export function useAgentTasks() {
  const value = useContext(AgentTasksContext);
  if (!value) throw new Error("AgentTasksProvider is required");
  return value;
}
