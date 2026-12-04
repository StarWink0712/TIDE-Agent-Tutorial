import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import { failureMessages } from "../../../shared/lib/readResource";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { useAgentTasks } from "../model/AgentTasksContext";
import { updateConversation } from "../model/workspace";
import {
  taskActive,
  taskLabels,
  retryTaskAllowed,
  referenceAvailable,
} from "../model/tasks";
import { researchTime } from "../model/research";
import TaskConfirmation, { TaskSnapshotView } from "./TaskConfirmation.jsx";
import RecordExportDialog from "./RecordExportDialog.jsx";
import { useAssistantContent } from "../model/useAssistantContent";
import { latestContent } from "../model/content";
import AssistantMarkdown from "./AssistantMarkdown";
import TaskAnswerActions from "./TaskAnswerActions";
import TaskTimeline from "./TaskTimeline";

const callLabels = {
  waiting: "等待确认",
  approving: "正在提交批准",
  approved: "已批准本次",
  denying: "正在提交拒绝",
  running: "执行中",
  succeeded: "已完成",
  failed: "失败",
  denied: "已拒绝",
  unknown: "结果未确认",
};
function ApprovalCard({ task, call }) {
  const { decide, approvalBlockReason } = useAgentTasks();
  const reason = approvalBlockReason(task, call);
  return (
    <section
      className="agent-task-approval"
      aria-label={`工具确认 ${call.tool.name}`}
    >
      <span className="agent-task-badge">需要确认</span>
      <h3>{call.tool.name}</h3>
      <p>
        {call.tool.serviceName} · {call.tool.version}
      </p>
      <p>{call.tool.description}</p>
      <strong>
        影响范围 ·{" "}
        {call.impact === "read"
          ? "只读"
          : call.impact === "write"
            ? "可能写入"
            : call.impact === "trading"
              ? "交易操作"
              : "未知"}
      </strong>
      <p>{call.impactDescription || "未提供影响说明"}</p>
      <details open>
        <summary>本次参数（已脱敏）</summary>
        <pre>{JSON.stringify(call.input, null, 2)}</pre>
      </details>
      {reason && <p role="status">{reason}</p>}
      {task.controlError && (
        <p role="alert">{failureMessages[task.controlError]}</p>
      )}
      <div className="agent-task-actions">
        <button
          className="button secondary"
          disabled={call.status !== "waiting" || task.status === "stopping"}
          onClick={() => decide(task.id, call.id, "deny")}
        >
          拒绝本次
        </button>
        <button
          className="button primary"
          disabled={!!reason}
          onClick={() => decide(task.id, call.id, "approve")}
        >
          批准本次
        </button>
      </div>
    </section>
  );
}
function TaskExecutionDetails({ task, defaultOpen = true }) {
  return (
    <details className="agent-task-steps" open={defaultOpen}>
      <summary>
        执行记录 <span>{task.steps.length + task.calls.length}</span>
      </summary>
      {!task.steps.length && !task.calls.length && <p>尚未收到执行步骤</p>}
      <ol>
        {task.steps.map((step) => (
          <li key={step.id} className={step.status}>
            <details>
              <summary>
                <span className="agent-task-step-dot" />
                {step.title}
                <small>
                  {step.status === "completed"
                    ? "已完成"
                    : step.status === "failed"
                      ? "失败"
                      : "执行中"}
                </small>
              </summary>
              <p>{step.detail || "未提供步骤详情"}</p>
            </details>
          </li>
        ))}
      </ol>
      {task.calls.map((call) => (
        <details className="agent-task-call" key={call.id}>
          <summary>
            {call.tool.name}
            <span>
              {callLabels[call.status]}
              {call.durationMs !== null && ` · ${call.durationMs} ms`}
            </span>
          </summary>
          <p>
            {call.tool.serviceName} / {call.tool.toolId} · {call.tool.version}
          </p>
          <h4>输入摘要</h4>
          <pre>{JSON.stringify(call.input, null, 2)}</pre>
          <h4>输出摘要</h4>
          <pre>
            {call.output === null
              ? "尚无返回内容"
              : JSON.stringify(call.output, null, 2)}
          </pre>
          {call.error && <p>{failureMessages[call.error]}</p>}
        </details>
      ))}
    </details>
  );
}
function InlineExecutionSummary({ task, active }) {
  const [expanded, setExpanded] = useState(active);
  const totalDuration = task.calls.reduce(
    (sum, call) => sum + (call.durationMs ?? 0),
    0,
  );
  const activeLabel =
    task.calls.findLast((call) =>
      ["running", "approved", "approving", "waiting"].includes(call.status),
    )?.tool.name ||
    task.steps.at(-1)?.title ||
    "正在处理";
  const parts = [];
  if (task.steps.length) parts.push(`${task.steps.length} 个步骤`);
  if (task.calls.length) parts.push(`${task.calls.length} 次工具调用`);
  if (!active && totalDuration > 0) {
    parts.push(
      totalDuration >= 1000
        ? `${(totalDuration / 1000).toFixed(1)}s`
        : `${totalDuration} ms`,
    );
  }
  return (
    <details
      className={`agent-task-inline-steps ${active ? "is-active" : ""}`}
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary role={active ? "status" : undefined}>
        <span className="agent-task-inline-dot" aria-hidden="true" />
        <span className="agent-task-inline-label">
          {active ? activeLabel : `已执行 ${parts.join(" · ")}`}
        </span>
        {active && parts.length > 0 && (
          <span className="agent-task-inline-meta">{parts.join(" · ")}</span>
        )}
        <Icon name="down" size={13} className="agent-task-inline-chevron" />
      </summary>
      <div className="agent-task-inline-body">
        {task.steps.length > 0 && (
          <ol>
            {task.steps.map((step) => (
              <li key={step.id} className={step.status}>
                <span className="agent-task-step-dot" />
                <span>{step.title}</span>
                <small>
                  {step.status === "completed"
                    ? "已完成"
                    : step.status === "failed"
                      ? "失败"
                      : "执行中"}
                </small>
              </li>
            ))}
          </ol>
        )}
        {task.calls.length > 0 && (
          <ul>
            {task.calls.map((call) => (
              <li key={call.id}>
                <strong>{call.tool.name}</strong>
                <span>
                  {callLabels[call.status]}
                  {call.durationMs !== null && ` · ${call.durationMs} ms`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
function TaskArtifactDialog({ artifact, close }) {
  const [error, setError] = useState("");
  return (
    <Modal title={artifact.title} close={close} className="agent-task-artifact">
      <pre>{artifact.content}</pre>
      {error && <p role="alert">{error}</p>}
      <div className="modal-footer">
        <button className="button secondary" onClick={close}>
          关闭
        </button>
        <button
          className="button primary"
          onClick={() => {
            try {
              downloadText(
                "tide-task-artifact.txt",
                artifact.content,
                "text/plain;charset=utf-8",
              );
            } catch {
              setError("下载失败，请重试。");
            }
          }}
        >
          下载文本
        </button>
      </div>
    </Modal>
  );
}
export default function TaskConversation({
  conversation,
  locateEvidence,
  compact = false,
  openContent,
  footer,
}) {
  const { workspace, setWorkspace } = useAgentWorkspace();
  const tasks = workspace.tasks.filter(
    (task) => task.conversationId === conversation.id,
  );
  const active = tasks.find(taskActive);
  const selected =
    tasks.find((task) => task.id === conversation.activeTaskId) || tasks.at(-1);
  if (!selected) return null;
  const message = (shown) => (
    <TaskMessage
      key={shown.id}
      conversation={conversation}
      shown={shown}
      active={active}
      compact={compact}
      locateEvidence={locateEvidence}
      openContent={openContent}
    />
  );
  if (compact) return message(active || selected);
  return (
    <TaskTimeline
      key={conversation.id}
      tasks={tasks}
      selectedTaskId={selected.id}
      onSelect={(id) =>
        setWorkspace((current) =>
          updateConversation(current, conversation.id, { activeTaskId: id }),
        )
      }
      footer={footer}
    >
      {message}
    </TaskTimeline>
  );
}

function TaskMessage({
  conversation,
  shown,
  active,
  compact,
  locateEvidence,
  openContent,
}) {
  const controller = useAgentTasks();
  const contents = useAssistantContent(conversation.id);
  const [retry, setRetry] = useState(null);
  const [approval, setApproval] = useState(null);
  const [artifact, setArtifact] = useState(null);
  const [contentError, setContentError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [details, setDetails] = useState(null);
  const pendingCalls = taskActive(shown)
    ? shown.calls.filter(
        (call) =>
          ["waiting", "approving", "denying"].includes(call.status) &&
          !controller.automaticallyApproves(shown, call),
      )
    : [];
  const approvalCall =
    approval?.taskId === shown.id
      ? pendingCalls.find((call) => call.id === approval.callId)
      : null;
  return (
    <section
      className={`agent-task-conversation ${compact ? "compact" : ""}`}
      aria-label={compact ? "任务摘要" : undefined}
    >
      {shown.status !== "completed" && (
        <header className="agent-task-heading">
          <div>
            <span className={`agent-task-status ${shown.status}`} role="status">
              {
                taskLabels[
                  shown.status === "awaiting_approval" && !pendingCalls.length
                    ? "running"
                    : shown.status
                ]
              }
            </span>
            {shown.snapshot.source.isSample && (
              <span className="assistant-draft-badge">任务样例</span>
            )}
          </div>
          <div className="agent-task-heading-actions">
            {pendingCalls.length > 0 && (
              <button
                className="button primary"
                onClick={() =>
                  setApproval({ taskId: shown.id, callId: pendingCalls[0].id })
                }
              >
                查看工具确认
              </button>
            )}
          </div>
        </header>
      )}
      <div className="assistant-user-message">{shown.snapshot.question}</div>
      {shown.error && (
        <p role="alert" className="agent-task-error">
          {failureMessages[shown.error]}
        </p>
      )}
      {shown.controlError && (
        <div role="alert" className="agent-task-error">
          控制请求未确认：{failureMessages[shown.controlError]}
          <button
            className="text-button"
            onClick={() => controller.reconnect(shown.id)}
          >
            重新连接
          </button>
        </div>
      )}
      {compact ? (
        <div className="agent-task-excerpt">
          {shown.body ? (
            <AssistantMarkdown isStreaming={taskActive(shown)}>
              {shown.body}
            </AssistantMarkdown>
          ) : (
            <p>{shown.steps.at(-1)?.title || "等待任务进度"}</p>
          )}
        </div>
      ) : (
        <>
          {(shown.steps.length > 0 || shown.calls.length > 0) && (
            <InlineExecutionSummary
              key={`${shown.id}-${taskActive(shown) ? "live" : "done"}`}
              task={shown}
              active={taskActive(shown)}
            />
          )}
          <section className="agent-task-result" aria-label="任务正文">
            <div className="assistant-message-author">
              <span className="research-emblem">T</span>
              <strong>TIDE</strong>
            </div>
            {shown.body ? (
              <AssistantMarkdown isStreaming={taskActive(shown)}>
                {shown.body}
              </AssistantMarkdown>
            ) : (
              <p className="agent-task-empty">
                {taskActive(shown) ? "等待任务返回内容" : "没有返回正文"}
              </p>
            )}
          </section>
          {contentError && (
            <p role="alert" className="agent-task-error">
              {contentError}
            </p>
          )}
          <TaskAnswerActions
            key={shown.id}
            text={shown.body}
            completedAt={shown.status === "completed" ? shown.endedAt : null}
            actions={[
              ...(shown.contents.length || shown.artifacts.length
                ? [
                    {
                      id: "contents",
                      label: `生成内容 · ${shown.contents.length + shown.artifacts.length}`,
                      icon: "panel",
                      run: () =>
                        setDetails({ taskId: shown.id, section: "生成内容" }),
                    },
                  ]
                : []),
              ...(shown.references.length
                ? [
                    {
                      id: "references",
                      label: `数据引用 · ${shown.references.length}`,
                      icon: "chart",
                      run: () =>
                        setDetails({ taskId: shown.id, section: "数据引用" }),
                    },
                  ]
                : []),
              {
                id: "context",
                label: "发起时的上下文",
                icon: "layers",
                run: () =>
                  setDetails({ taskId: shown.id, section: "发起时的上下文" }),
              },
              ...(shown.steps.length || shown.calls.length
                ? [
                    {
                      id: "execution",
                      label: "执行记录",
                      icon: "clock",
                      run: () =>
                        setDetails({ taskId: shown.id, section: "执行记录" }),
                    },
                  ]
                : []),
              ...(retryTaskAllowed(shown)
                ? [
                    {
                      id: "retry",
                      label: "重试只读分析",
                      icon: "reset",
                      disabled:
                        !!active ||
                        !controller.available ||
                        !controller.preparedSnapshot(conversation.id, shown.id),
                      run: () =>
                        setRetry({
                          id: shown.id,
                          snapshot: controller.preparedSnapshot(
                            conversation.id,
                            shown.id,
                          ),
                        }),
                    },
                  ]
                : []),
              {
                id: "export",
                label: "导出对话与任务",
                icon: "download",
                run: () => setExporting(true),
              },
            ]}
          />
        </>
      )}
      {details?.taskId === shown.id && (
        <Modal
          title={details.section}
          close={() => setDetails(null)}
          className="agent-answer-details"
        >
          <div className="agent-task-meta">
            <span>
              {taskLabels[shown.status]} · {shown.snapshot.model.modelId}
            </span>
            <time>{researchTime(Date.parse(shown.createdAt))}</time>
          </div>
          {details.section === "发起时的上下文" && (
            <TaskSnapshotView snapshot={shown.snapshot} />
          )}
          {details.section === "执行记录" && (
            <TaskExecutionDetails task={shown} />
          )}
          {details.section === "数据引用" && (
            <div className="agent-answer-reference-list">
              {shown.references.map((reference) => (
                <button
                  className="text-button"
                  key={reference.id}
                  disabled={!referenceAvailable(shown, reference)}
                  onClick={() => {
                    setDetails(null);
                    locateEvidence(shown.snapshot.context, {
                      ...reference,
                      detail: reference.title,
                    });
                  }}
                >
                  {reference.title}
                  <span>
                    {referenceAvailable(shown, reference)
                      ? "查看图表"
                      : "来源范围不可用"}
                  </span>
                </button>
              ))}
            </div>
          )}
          {details.section === "生成内容" && (
            <div className="agent-answer-content-list">
              {shown.contents.map((item) => (
                <button
                  className="button secondary"
                  key={item.id}
                  onClick={() => {
                    setDetails(null);
                    contents.open(item.id);
                  }}
                >
                  <Icon name="panel" size={15} />
                  {latestContent(item).title}
                </button>
              ))}
              {shown.artifacts.map((item) => (
                <button
                  className="button secondary"
                  key={item.id}
                  onClick={() => {
                    setDetails(null);
                    if (openContent) {
                      setContentError("");
                      void contents
                        .publish(
                          item.title,
                          {
                            kind: "document",
                            format: item.format,
                            text: item.content,
                          },
                          `task-${shown.id}-${item.id}`,
                        )
                        .catch((failure) => setContentError(failure.message));
                    } else setArtifact(item);
                  }}
                >
                  <Icon name="book" size={15} />
                  {item.title}
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {approvalCall && (
        <Modal
          title="工具操作确认"
          close={() => setApproval(null)}
          className="agent-task-approval-dialog"
        >
          <ApprovalCard task={shown} call={approvalCall} />
        </Modal>
      )}
      {retry && (
        <TaskConfirmation
          conversationId={conversation.id}
          snapshot={retry.snapshot}
          retryOf={retry.id}
          close={() => setRetry(null)}
        />
      )}
      {artifact && (
        <TaskArtifactDialog
          artifact={artifact}
          close={() => setArtifact(null)}
        />
      )}
      {exporting && (
        <RecordExportDialog
          target={{ kind: "conversations", conversations: [conversation] }}
          close={() => setExporting(false)}
        />
      )}
    </section>
  );
}
