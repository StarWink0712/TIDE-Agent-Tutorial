import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import {
  removeDocument,
  saveDocument,
  validateDocument,
} from "../model/instructionDocuments";

function DocumentEditor({ document, documents, close, save }) {
  const [draft, setDraft] = useState(document);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const importFile = (file) => {
    if (!file) return;
    if (!/\.md$/i.test(file.name) || file.size > 96000) {
      setError("请选择不超过 96 KB 的 .md 文件。");
      return;
    }
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => {
      setDraft((current) => ({
        ...current,
        name: file.name,
        content: String(reader.result),
      }));
      setError("");
      setReading(false);
    };
    reader.onerror = () => {
      setError("文件读取失败，请重试。");
      setReading(false);
    };
    reader.readAsText(file);
  };
  return (
    <Modal
      title={document.revision ? "编辑指令文档" : "新建指令文档"}
      close={close}
      className="assistant-document-editor"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const error = validateDocument(draft, documents);
          setError(error);
          if (!error) save(draft);
        }}
      >
        <div className="assistant-document-fields">
          <label>
            文件名
            <input
              aria-label="文档文件名"
              value={draft.name}
              maxLength={80}
              placeholder="AGENTS.md"
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
          </label>
          <label className="assistant-document-import">
            导入 .md
            <input
              aria-label="导入 Markdown 文档"
              type="file"
              accept=".md"
              disabled={reading}
              onChange={(event) => importFile(event.target.files[0])}
            />
          </label>
          <label>
            内容
            <textarea
              aria-label="文档内容"
              value={draft.content}
              maxLength={24000}
              rows={14}
              onChange={(event) =>
                setDraft({ ...draft, content: event.target.value })
              }
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="assistant-record-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button className="button primary" disabled={reading}>
            {reading ? "读取中" : "保存文档"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function InstructionLibrary() {
  const { workspace, setWorkspace } = useAgentWorkspace();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const documents = workspace.documents.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const create = () =>
    setEditing({
      id: crypto.randomUUID(),
      name: "",
      content: "",
      enabled: true,
      revision: 0,
    });
  return (
    <div className="assistant-document-library">
      <div className="assistant-library-header">
        <label className="search-field">
          <Icon name="search" size={16} />
          <input
            aria-label="搜索指令文档"
            placeholder="搜索文档"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button className="button primary" onClick={create}>
          <Icon name="plus" size={15} />
          新建文档
        </button>
      </div>
      {documents.length ? (
        <div className="assistant-document-list">
          {documents.map((document) => (
            <article
              key={document.id}
              aria-label={document.name}
              className="assistant-document-row"
            >
              <Icon name="book" size={20} />
              <button
                className="assistant-document-open"
                onClick={() => setEditing(document)}
              >
                <strong>{document.name}</strong>
                <span>
                  {document.content.split("\n").find((line) => line.trim())}
                </span>
              </button>
              <span className="assistant-draft-badge">
                v{document.revision}
              </span>
              <label>
                <input
                  type="checkbox"
                  aria-label={`启用文档 ${document.name}`}
                  checked={document.enabled}
                  onChange={() =>
                    setWorkspace((current) =>
                      saveDocument(current, {
                        ...document,
                        enabled: !document.enabled,
                      }),
                    )
                  }
                />
                启用
              </label>
              <button
                className="text-button"
                onClick={() => setEditing(document)}
              >
                编辑
              </button>
              <button
                className="text-button"
                onClick={() => setDeleting(document)}
              >
                删除
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="assistant-library-empty">
          <Icon name="book" size={28} />
          <h3>{query ? "没有匹配的文档" : "暂无指令文档"}</h3>
          <p>
            添加 AGENTS.md、研究规范或其他 Markdown 文档，在对话中通过 @ 引用。
          </p>
          <button className="button secondary" onClick={create}>
            新建或导入文档
          </button>
        </div>
      )}
      {editing && (
        <DocumentEditor
          document={editing}
          documents={workspace.documents}
          close={() => setEditing(null)}
          save={(document) => {
            setWorkspace((current) => saveDocument(current, document));
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <Modal title="删除指令文档" close={() => setDeleting(null)}>
          <p className="modal-description">
            删除「{deleting.name}」及对话中的选择？已发起任务的文档快照保留。
          </p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={() => {
                setWorkspace((current) => removeDocument(current, deleting.id));
                setDeleting(null);
              }}
            >
              确认删除文档
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
