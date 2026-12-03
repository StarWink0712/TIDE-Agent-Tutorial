// 学习入口：第 02、05、06 章。这里收集用户输入，不直接请求模型厂商。
// 主线是 send -> AgentTasksContext -> localAgent.ts -> 业务网关 -> Agent 服务。
import { useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Icon from "../../../shared/ui/Icon.jsx";
import { useAgentTasks } from "../model/AgentTasksContext";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { updateConversation } from "../model/workspace";
import { availableCapabilities } from "../model/capabilities";
import { referenceQuery } from "../model/composerReferences";
import { resolveTaskModel, taskActive } from "../model/tasks";
import TaskContextEditor from "./TaskContextEditor.jsx";
import TaskQueue from "./TaskQueue";
import ConversationFiles from "./ConversationFiles";
import { linkedContentSnapshot } from "../model/content";

export default function TaskComposer({ conversation, inputRef }) {
  const tasks = useAgentTasks();
  const navigate = useNavigate();
  const { workspace, setWorkspace } = useAgentWorkspace();
  const linkedContent = linkedContentSnapshot(
    workspace.contents,
    conversation.id,
    conversation.linkedContent,
  );
  const [editingContext, setEditingContext] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const localInput = useRef(null);
  const menuRef = useRef(null);
  const input = inputRef || localInput;
  const menuId = useId();
  const [reference, setReference] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const choices =
    reference?.trigger === "@"
      ? workspace.documents
          .filter((document) => document.enabled)
          .map((document) => ({
            kind: "document",
            id: document.id,
            name: document.name,
            detail: "指令文档",
          }))
      : availableCapabilities(
          workspace.skills,
          tasks.environment.researchCommands,
        );
  const matches = reference
    ? choices.filter((item) =>
        `${item.name} ${item.detail}`.toLowerCase().includes(reference.query),
      )
    : [];
  const selectedSkills = workspace.skills.filter((skill) =>
    conversation.skillIds.includes(skill.id),
  );
  const selectedDocuments = workspace.documents.filter((document) =>
    conversation.documentIds.includes(document.id),
  );
  const context =
    conversation.taskContext === undefined
      ? conversation.research?.context
      : conversation.taskContext;
  const activeTask = workspace.tasks.find(
    (task) => task.conversationId === conversation.id && taskActive(task),
  );
  const snapshot = tasks.preparedSnapshot(conversation.id);
  const selectedModel = resolveTaskModel(
    tasks.environment.models,
    conversation.taskModelId ?? tasks.environment.defaultModelId,
  );
  const queued = tasks.queue.conversations[conversation.id]?.items.length > 0;
  const reason = tasks.startBlockReason(conversation.id, snapshot, true);
  const stopping =
    activeTask?.status === "stopping" && !activeTask.controlError;
  const adjustment =
    activeTask && snapshot
      ? {
          ...snapshot,
          question: `原问题：\n${activeTask.snapshot.question}\n\n调整要求（以此为准）：\n${snapshot.question}`,
        }
      : null;
  const adjustmentReason =
    reason ||
    (adjustment
      ? tasks.startBlockReason(conversation.id, adjustment, true)
      : "");
  const update = (changes) =>
    setWorkspace((current) =>
      updateConversation(current, conversation.id, changes),
    );
  const send = async () => {
    // 当前忙或已有待发送消息时走队列，空闲时直接创建任务。
    // 使用准备好的 snapshot，避免排队后输入框又被编辑而改变已发送问题。
    if (reason || !snapshot || tasks.queue.busy) return;
    const accepted =
      activeTask || queued
        ? await tasks.queue.enqueue(conversation.id, snapshot)
        : tasks.start(conversation.id, snapshot);
    if (accepted) setReference(null);
  };
  const selectReference = (item) => {
    // / 不是服务端执行指令语法：选 Skill 会记录技能 id，选研究工具会导航到对应页面。
    // @ 文档只表示前端选择；当前本地适配器仍会拒绝未接入的指令文档/外部 MCP。
    const draft =
      conversation.draft.slice(0, reference.start) +
      conversation.draft.slice(reference.end);
    const changes = { draft };
    if (item.kind === "document")
      changes.documentIds = [
        ...new Set([...conversation.documentIds, item.id]),
      ];
    if (item.kind === "skill")
      changes.skillIds = [...new Set([...conversation.skillIds, item.id])];
    update(changes);
    setReference(null);
    if (item.kind === "research") navigate(item.href);
    else requestAnimationFrame(() => input.current?.focus());
  };
  const insertTrigger = (trigger) => {
    const caret = input.current?.selectionStart ?? conversation.draft.length;
    const prefix = conversation.draft.slice(0, caret);
    const token = `${prefix && !/\s$/.test(prefix) ? " " : ""}${trigger}`;
    const draft = prefix + token + conversation.draft.slice(caret);
    update({ draft });
    setReference(referenceQuery(draft, caret + token.length));
    setActiveIndex(0);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(
        caret + token.length,
        caret + token.length,
      );
    });
  };
  return (
    <div className="assistant-composer agent-task-composer">
      <TaskQueue conversationId={conversation.id} />
      {(linkedContent ||
        selectedDocuments.length > 0 ||
        selectedSkills.length > 0) && (
        <div className="agent-task-composer-context">
          {linkedContent && (
            <span
              className="assistant-skill-chip"
              title={`关联内容 v${linkedContent.revision}`}
            >
              <Icon name="panel" size={14} />
              {linkedContent.title} · v{linkedContent.revision}
              <button
                aria-label="取消关联内容"
                onClick={() => update({ linkedContent: null })}
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          )}
          {selectedDocuments.map((document) => (
            <span className="assistant-skill-chip" key={document.id}>
              @{document.name}
              <button
                aria-label={`移除文档 ${document.name}`}
                onClick={() =>
                  update({
                    documentIds: conversation.documentIds.filter(
                      (id) => id !== document.id,
                    ),
                  })
                }
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
          {selectedSkills.map((skill) => (
            <span className="assistant-skill-chip" key={skill.id}>
              /{skill.name}
              <button
                aria-label={`从当前对话移除 ${skill.name}`}
                onClick={() =>
                  update({
                    skillIds: conversation.skillIds.filter(
                      (id) => id !== skill.id,
                    ),
                  })
                }
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {reference && (
        <div
          className="assistant-reference-menu"
          ref={menuRef}
          id={menuId}
          role="listbox"
          aria-label={
            reference.trigger === "@" ? "引用指令文档" : "选择 Skill 或研究工具"
          }
        >
          {matches.length ? (
            matches.map((item, index) => (
              <button
                id={`${menuId}-${index}`}
                key={`${item.kind}:${item.id}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectReference(item)}
              >
                <Icon
                  name={
                    item.kind === "document"
                      ? "book"
                      : item.kind === "skill"
                        ? "layers"
                        : "chart"
                  }
                  size={15}
                />
                <span>
                  {item.name}
                  <small>{item.detail}</small>
                </span>
              </button>
            ))
          ) : (
            <p>
              {reference.trigger === "@"
                ? "没有可用文档，请在能力库中添加。"
                : "没有匹配的能力。"}
            </p>
          )}
        </div>
      )}
      <textarea
        ref={input}
        aria-label="对话草稿"
        aria-controls={reference ? menuId : undefined}
        aria-expanded={!!reference}
        aria-autocomplete="list"
        aria-activedescendant={
          reference && matches.length ? `${menuId}-${activeIndex}` : undefined
        }
        value={conversation.draft}
        maxLength={6000}
        placeholder={
          activeTask
            ? "输入下一条消息，Enter 加入队列"
            : "输入问题，@ 引用文档，/ 选择能力"
        }
        onChange={(event) => {
          update({ draft: event.target.value });
          setReference(
            referenceQuery(event.target.value, event.target.selectionStart),
          );
          setActiveIndex(0);
        }}
        onClick={(event) => {
          setReference(
            referenceQuery(
              event.currentTarget.value,
              event.currentTarget.selectionStart,
            ),
          );
          setActiveIndex(0);
        }}
        onKeyDown={(event) => {
          if (
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          )
            return;
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.altKey
          ) {
            event.preventDefault();
            if (event.repeat) return;
            if (reference) {
              if (matches.length) selectReference(matches[activeIndex]);
            } else send();
            return;
          }
          if (!reference) return;
          if (event.key === "Escape") {
            event.preventDefault();
            setReference(null);
          }
          if (matches.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            const index =
              (activeIndex +
                (event.key === "ArrowDown" ? 1 : matches.length - 1)) %
              matches.length;
            setActiveIndex(index);
            const menu = menuRef.current;
            const option = menu.children[index];
            const bottom = option.offsetTop + option.offsetHeight;
            if (option.offsetTop < menu.scrollTop)
              menu.scrollTop = option.offsetTop;
            else if (bottom > menu.scrollTop + menu.clientHeight)
              menu.scrollTop = bottom - menu.clientHeight;
          }
        }}
      />
      <div className="assistant-composer-footer">
        <div className="assistant-composer-controls">
          <button
            className={`icon-button assistant-context-control ${context ? "has-context" : ""}`}
            aria-label="编辑行情上下文"
            aria-haspopup="dialog"
            title={
              context
                ? `${context.contract.code} · ${context.period} · ${context.candles.length} 根`
                : "添加行情上下文"
            }
            onClick={() => setEditingContext(true)}
          >
            <Icon name="chart" size={16} />
          </button>
          <button
            className="icon-button"
            aria-label="引用文档"
            title="引用文档 @"
            onClick={() => insertTrigger("@")}
          >
            @
          </button>
          <button
            className="icon-button"
            aria-label="选择能力"
            title="选择能力 /"
            onClick={() => insertTrigger("/")}
          >
            /
          </button>
          {tasks.toolServices && (
            <button
              className="icon-button"
              aria-label="对话文件"
              title="上传与下载文件"
              onClick={() => setShowFiles(true)}
            >
              <Icon name="book" size={16} />
            </button>
          )}
          {selectedModel && (
            <select
              aria-label="任务模型"
              title="模型"
              onFocus={() => void tasks.environment.refreshModels?.()}
              value={selectedModel.providerId}
              onChange={(event) => update({ taskModelId: event.target.value })}
            >
              {tasks.environment.models.map((model) => (
                <option
                  key={model.providerId}
                  value={model.providerId}
                  title={model.providerName}
                >
                  {model.modelId}
                  {model.available ? "" : " · 未连接"}
                </option>
              ))}
            </select>
          )}
          {!selectedModel && tasks.environment.modelsLoading && (
            <span role="status">加载中…</span>
          )}
          {!tasks.environment.models.length &&
            !tasks.environment.modelsLoading && (
              <button
                className="text-button"
                onClick={() => navigate("/settings")}
              >
                添加模型
              </button>
            )}
        </div>
        <div className="assistant-composer-submit">
          {activeTask && conversation.draft.trim() && (
            <>
              <button
                className="text-button"
                disabled={
                  tasks.queue.busy ||
                  !!adjustmentReason ||
                  activeTask.status === "stopping"
                }
                title={
                  adjustmentReason || "停止当前任务，按原问题和新指令重新执行"
                }
                onClick={async () => {
                  if (
                    adjustment &&
                    (await tasks.queue.enqueue(
                      conversation.id,
                      adjustment,
                      true,
                      snapshot.question,
                    ))
                  )
                    setReference(null);
                }}
              >
                立即调整
              </button>
              <button
                className="icon-button"
                aria-label="加入队列"
                title={reason || "加入队列（Enter）"}
                disabled={!!reason || tasks.queue.busy}
                onClick={send}
              >
                <Icon name="send" size={16} />
              </button>
            </>
          )}
          {activeTask ? (
            <button
              className="button primary assistant-stop"
              aria-label={
                stopping
                  ? "等待停止确认"
                  : activeTask.controlError && activeTask.status === "stopping"
                    ? "重试停止"
                    : "停止任务"
              }
              title={stopping ? "正在停止" : "停止当前任务并暂停队列"}
              disabled={stopping}
              onClick={() => {
                if (!tasks.queue.persisted) tasks.queue.pause(conversation.id);
                void tasks.stop(activeTask.id);
              }}
            >
              <span className="assistant-stop-square" aria-hidden="true" />
            </button>
          ) : (
            <button
              className="button primary assistant-send"
              aria-label={queued ? "加入队列" : "发送"}
              disabled={!!reason || tasks.queue.busy}
              title={
                reason ||
                (queued
                  ? "加入队列（Enter）"
                  : "发送（Enter），换行（Shift+Enter）")
              }
              onClick={send}
            >
              <Icon name="send" size={15} />
            </button>
          )}
        </div>
      </div>
      {tasks.environment.modelsError && (
        <div className="assistant-model-error" role="alert">
          <span>{tasks.environment.modelsError}</span>
          <button
            className="text-button"
            onClick={() => void tasks.environment.refreshModels?.()}
          >
            重试
          </button>
        </div>
      )}
      {editingContext && (
        <TaskContextEditor
          context={context || null}
          close={() => setEditingContext(false)}
          save={(context) => {
            update({ taskContext: context });
            setEditingContext(false);
          }}
        />
      )}
      {showFiles && (
        <ConversationFiles
          key={conversation.id}
          conversationId={conversation.id}
          running={!!activeTask}
          close={() => setShowFiles(false)}
        />
      )}
    </div>
  );
}
