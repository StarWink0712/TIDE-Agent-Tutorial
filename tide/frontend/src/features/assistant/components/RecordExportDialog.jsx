import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import {
  buildRecordExport,
  serializeRecordExport,
} from "../model/recordExport";
import { conversationTitle } from "../model/workspace";
import { researchTime } from "../model/research";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";

export default function RecordExportDialog({ target, close }) {
  const { workspace } = useAgentWorkspace();
  const [format, setFormat] = useState("md");
  const [includeBody, setIncludeBody] = useState(false);
  const [error, setError] = useState("");
  const [exportedAt] = useState(() => new Date().toISOString());
  const document = buildRecordExport(
    target.kind === "conversations"
      ? { ...target, tasks: workspace.tasks }
      : target,
    includeBody,
    exportedAt,
  );
  const text = serializeRecordExport(document, format);
  const items =
    target.kind === "record"
      ? [
          {
            title: target.record.title,
            context: target.record.context,
            taskCount: 0,
          },
        ]
      : target.conversations.map((item) => ({
          title: conversationTitle(item),
          context: item.research?.context,
          taskCount: workspace.tasks.filter(
            (task) => task.conversationId === item.id,
          ).length,
        }));
  const hasTasks = items.some((item) => item.taskCount > 0);
  return (
    <Modal title="确认导出" close={close} className="assistant-export-dialog">
      <p className="modal-description">
        {target.kind === "record"
          ? `1 份研究记录，包含结果、${format === "json" ? "数据快照" : "数据范围"}与用户备注。`
          : `${items.length} 条对话，包含标题、时间、Skill 引用与研究结果。${hasTasks ? "任务结果、产物和工具输入输出摘要一并导出。" : ""}`}
      </p>
      <ul className="assistant-export-scope" aria-label="导出范围">
        {items.map((item, index) => (
          <li key={index}>
            <strong>{item.title}</strong>
            {item.context ? (
              <span>
                {item.context.contract.code} · {item.context.period} ·{" "}
                {item.context.candles.length} 根样本
                <br />
                {item.context.candles.length > 0 &&
                  `${researchTime(item.context.candles[0].time)} 至 ${researchTime(item.context.candles.at(-1).time)}`}
              </span>
            ) : item.taskCount === 0 ? (
              <span>对话草稿，无研究结果</span>
            ) : null}
            {item.taskCount > 0 && <span>{item.taskCount} 个任务记录</span>}
          </li>
        ))}
      </ul>
      <div className="assistant-export-options">
        <label>
          文件格式
          <select
            aria-label="导出格式"
            value={format}
            onChange={(event) => setFormat(event.target.value)}
          >
            <option value="md">Markdown</option>
            <option value="json">JSON</option>
          </select>
        </label>
        {target.kind === "conversations" ? (
          <label>
            <input
              type="checkbox"
              checked={includeBody}
              onChange={(event) => setIncludeBody(event.target.checked)}
            />
            {hasTasks
              ? "包含对话正文（任务问题、追问与未发送草稿）"
              : "包含对话正文（追问与未发送草稿）"}
          </label>
        ) : (
          <p>不包含来源对话正文。</p>
        )}
      </div>
      <details className="assistant-export-preview">
        <summary>查看导出内容</summary>
        <pre>{text}</pre>
      </details>
      {error && (
        <p className="assistant-record-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-footer">
        <button className="button secondary" onClick={close}>
          取消
        </button>
        <button
          className="button primary"
          onClick={() => {
            try {
              downloadText(
                `tide-${target.kind === "record" ? "research" : "conversations"}-${exportedAt.replace(/[:.]/g, "-")}.${format}`,
                text,
                format === "md"
                  ? "text/markdown;charset=utf-8"
                  : "application/json",
              );
              close();
            } catch {
              setError("导出失败，请重试。");
            }
          }}
        >
          下载文件
        </button>
      </div>
    </Modal>
  );
}
