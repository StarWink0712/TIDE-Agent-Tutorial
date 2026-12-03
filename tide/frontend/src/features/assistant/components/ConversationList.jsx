import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import {
  conversationTitle,
  deleteConversation,
  filterConversations,
  selectConversation,
  updateConversation,
} from "../model/workspace";
import RecordExportDialog from "./RecordExportDialog.jsx";
import { taskActive, taskLabels } from "../model/tasks";
import { useAgentTasks } from "../model/AgentTasksContext";

function RenameConversation({ conversation, save, close }) {
  const [title, setTitle] = useState(conversationTitle(conversation));
  const [error, setError] = useState("");
  return (
    <Modal title="重命名对话" close={close}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!title.trim()) {
            setError("请输入对话名称。");
            return;
          }
          try {
            await save(title.trim());
          } catch (error) {
            setError(error.message);
          }
        }}
      >
        <label className="assistant-record-field">
          对话名称
          <input
            value={title}
            maxLength={80}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        {error && (
          <p className="assistant-record-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button className="button primary">保存名称</button>
        </div>
      </form>
    </Modal>
  );
}
export default function ConversationList({ newConversation }) {
  const { workspace, conversation, setWorkspace } = useAgentWorkspace();
  const controller = useAgentTasks();
  const [operationError, setOperationError] = useState("");
  const isSaved = (id) =>
    workspace.conversations.some((item) => item.id === id && item.persisted) ||
    workspace.tasks.some(
      (task) =>
        task.conversationId === id && task.snapshot.source.id === "tide-agent",
    );
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(conversation.archived);
  const [menu, setMenu] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [exporting, setExporting] = useState(null);
  const visible = filterConversations(workspace.conversations, query, archived);
  const selected = workspace.conversations.filter((item) =>
    selectedIds.includes(item.id),
  );
  const archive = async (item) => {
    try {
      if (isSaved(item.id))
        await controller.updateRemoteConversation?.(
          item.id,
          conversationTitle(item),
          !item.archived,
        );
      setWorkspace((current) =>
        updateConversation(current, item.id, { archived: !item.archived }),
      );
      setMenu(null);
      setOperationError("");
    } catch (error) {
      setOperationError(error.message);
    }
  };
  return (
    <aside className="assistant-conversations panel" aria-label="对话记录列表">
      {(operationError || controller.restoreError) && (
        <p role="alert">{operationError || controller.restoreError}</p>
      )}
      <div className="assistant-rail-heading">
        <h2>对话记录</h2>
        <span>{workspace.conversations.length}</span>
      </div>
      <button
        className="button secondary assistant-new-chat"
        onClick={() => {
          newConversation();
          setQuery("");
          setArchived(false);
        }}
      >
        <Icon name="plus" size={16} />
        新对话
      </button>
      <label className="assistant-conversation-search">
        <Icon name="search" size={15} />
        <input
          aria-label="搜索对话"
          placeholder="搜索标题或问题"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div
        className="assistant-record-tabs"
        role="group"
        aria-label="对话归档筛选"
      >
        <button aria-pressed={!archived} onClick={() => setArchived(false)}>
          全部
        </button>
        <button aria-pressed={archived} onClick={() => setArchived(true)}>
          已归档
        </button>
      </div>
      <div className="assistant-conversation-list">
        {visible.map((item) => {
          const title = conversationTitle(item);
          let status = item.draft ? "未发送草稿" : "空白对话";
          if (item.research)
            status = item.research.report ? "量价研究记录" : "待确认分析范围";
          const task = workspace.tasks
            .filter((task) => task.conversationId === item.id)
            .at(-1);
          if (task)
            status = task.status === "completed" ? "" : taskLabels[task.status];
          const queued =
            controller.queue.conversations[item.id]?.items.length || 0;
          if (queued && (!task || !taskActive(task)))
            status = `待发送 ${queued}`;
          const deleteBlocked =
            !!queued ||
            workspace.tasks.some(
              (task) => task.conversationId === item.id && taskActive(task),
            );
          return (
            <div className="assistant-conversation-row" key={item.id}>
              <div className="assistant-conversation-main">
                <input
                  type="checkbox"
                  aria-label={`选择导出 ${title}`}
                  checked={selectedIds.includes(item.id)}
                  onChange={(event) =>
                    setSelectedIds((current) =>
                      event.target.checked
                        ? [...current, item.id]
                        : current.filter((id) => id !== item.id),
                    )
                  }
                />
                <button
                  className={`assistant-conversation ${item.id === conversation.id ? "active" : ""}`}
                  aria-pressed={item.id === conversation.id}
                  onClick={() =>
                    setWorkspace((current) =>
                      selectConversation(current, item.id),
                    )
                  }
                >
                  <span>
                    <strong>{title}</strong>
                    {status && (
                      <small className="assistant-conversation-meta">
                        <span>{status}</span>
                      </small>
                    )}
                  </span>
                </button>
                <button
                  className="icon-button"
                  aria-label={`管理对话 ${title}`}
                  aria-expanded={menu === item.id}
                  onClick={() => setMenu(menu === item.id ? null : item.id)}
                >
                  <Icon name="sliders" size={15} />
                </button>
              </div>
              {menu === item.id && (
                <div
                  className="assistant-conversation-menu"
                  aria-label={`对话操作 ${title}`}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setMenu(null);
                  }}
                >
                  <button
                    onClick={() => {
                      setRenaming(item);
                      setMenu(null);
                    }}
                  >
                    重命名
                  </button>
                  <button onClick={() => archive(item)}>
                    {item.archived ? "恢复对话" : "归档对话"}
                  </button>
                  <button
                    onClick={() => {
                      setExporting([item]);
                      setMenu(null);
                    }}
                  >
                    导出对话
                  </button>
                  <button
                    disabled={deleteBlocked}
                    title={
                      deleteBlocked
                        ? "请先停止任务并清空待发送消息"
                        : "删除对话"
                    }
                    onClick={() => {
                      setDeleting(item);
                      setMenu(null);
                    }}
                  >
                    删除对话
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {!visible.length && (
          <div className="assistant-conversation-empty">
            <p>
              {query.trim()
                ? "没有匹配的对话"
                : archived
                  ? "暂无已归档对话"
                  : "暂无未归档对话"}
            </p>
            {query.trim() && (
              <button className="text-button" onClick={() => setQuery("")}>
                清除搜索
              </button>
            )}
          </div>
        )}
      </div>
      <button
        className="button secondary assistant-export-selected"
        disabled={!selected.length}
        onClick={() => setExporting(selected)}
      >
        导出所选{selected.length ? `（${selected.length}）` : ""}
      </button>
      {renaming && (
        <RenameConversation
          conversation={renaming}
          close={() => setRenaming(null)}
          save={async (title) => {
            if (isSaved(renaming.id))
              await controller.updateRemoteConversation?.(
                renaming.id,
                title,
                renaming.archived,
              );
            setWorkspace((current) =>
              updateConversation(current, renaming.id, { title }),
            );
            setRenaming(null);
          }}
        />
      )}
      {deleting && (
        <Modal title="删除对话" close={() => setDeleting(null)}>
          <p className="modal-description">
            永久删除「{conversationTitle(deleting)}
            」？本地聊天记录、任务、草稿及关联内容将一并删除，无法恢复。已单独收藏的研究记录和
            Skill 库保留。
          </p>
          <div className="modal-footer">
            {operationError && <p role="alert">{operationError}</p>}
            <button
              className="button secondary"
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              disabled={
                !!controller.queue.conversations[deleting.id]?.items.length ||
                workspace.tasks.some(
                  (task) =>
                    task.conversationId === deleting.id && taskActive(task),
                )
              }
              onClick={async () => {
                try {
                  if (isSaved(deleting.id))
                    await controller.deleteRemoteConversation?.(deleting.id);
                  setWorkspace((current) =>
                    deleteConversation(current, deleting.id),
                  );
                  setSelectedIds((current) =>
                    current.filter((id) => id !== deleting.id),
                  );
                  setDeleting(null);
                } catch (error) {
                  setOperationError(error.message);
                }
              }}
            >
              确认删除对话
            </button>
          </div>
        </Modal>
      )}
      {exporting && (
        <RecordExportDialog
          target={{ kind: "conversations", conversations: exporting }}
          close={() => setExporting(null)}
        />
      )}
    </aside>
  );
}
