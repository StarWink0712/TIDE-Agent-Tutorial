import { useEffect, useRef, useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { useAgentTasks } from "../model/AgentTasksContext";
import type { WorkspaceFile } from "../model/generalTools";
import "../tools.css";

export default function ConversationFiles({
  conversationId,
  running,
  close,
}: {
  conversationId: string;
  running: boolean;
  close: () => void;
}) {
  const { toolServices } = useAgentTasks();
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!toolServices) return;
    const controller = new AbortController();
    void toolServices
      .listFiles(conversationId, controller.signal)
      .then(
        (value) => {
          if (!controller.signal.aborted) setFiles(value);
        },
        (failure: Error) => {
          if (!controller.signal.aborted) setError(failure.message);
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [toolServices, conversationId, running]);
  return (
    <Modal title="对话文件" close={close}>
      <div className="agent-files-actions">
        <button
          className="button secondary"
          disabled={!toolServices || pending || running || loading}
          title={running ? "当前任务结束后可上传" : "单个文件最多 5 MB"}
          onClick={() => input.current?.click()}
        >
          <Icon name="plus" size={15} />
          上传文件
        </button>
        <span>PDF · Word · Excel · CSV · Python · PNG</span>
        <input
          ref={input}
          hidden
          type="file"
          aria-label="上传对话文件"
          accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.json,.py,.yaml,.yml,.png"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file || !toolServices) return;
            setPending(true);
            setError("");
            try {
              const saved = await toolServices.uploadFile(conversationId, file);
              setFiles((current) => [...current, saved]);
            } catch (failure) {
              setError(
                failure instanceof Error ? failure.message : "文件上传失败。",
              );
            } finally {
              setPending(false);
            }
          }}
        />
      </div>
      {error && (
        <p role="alert" className="assistant-record-error">
          {error}
        </p>
      )}
      {pending && <p role="status">正在上传</p>}
      {loading && <p role="status">正在读取文件列表</p>}
      {!files.length && !error && !pending && !loading && (
        <p className="agent-files-empty">当前对话还没有文件</p>
      )}
      <ul className="agent-files-list">
        {files.map((file) => (
          <li key={file.name}>
            <div>
              <strong>{file.name}</strong>
              <small>{(file.size / 1024).toFixed(1)} KB</small>
            </div>
            <button
              className="icon-button"
              aria-label={`下载 ${file.name}`}
              onClick={async () => {
                try {
                  await toolServices?.downloadFile(conversationId, file.name);
                } catch (failure) {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : "文件下载失败。",
                  );
                }
              }}
            >
              <Icon name="download" size={16} />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
