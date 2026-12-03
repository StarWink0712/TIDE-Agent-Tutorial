import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { createImportedSkill, validateSkillImport } from "../model/skillImport";

export default function SkillImporter({
  skill,
  skills,
  save,
  close,
  canImport,
}) {
  const source = skill?.source;
  const [draft, setDraft] = useState({
    name: skill?.name || "",
    identifier: skill?.identifier || "",
    method: source?.kind === "repository" ? "repository" : "local",
    files: source?.kind === "local" ? source.files : [],
    url: source?.kind === "repository" ? source.url : "",
    ref: source?.kind === "repository" ? source.ref : "",
    path: source?.kind === "repository" ? source.path : "",
  });
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState([]);
  const update = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
    setConflicts([]);
  };
  return (
    <Modal
      title={skill ? "导入来源" : "导入 Skill"}
      eyebrow="IMPORT SKILL"
      className="skill-importer"
      close={close}
      closeLabel="关闭 Skill 导入"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const issue = validateSkillImport(draft, [], skill?.id);
          setError(issue);
          if (issue) return;
          const matches = skills.filter(
            (item) =>
              item.id !== skill?.id &&
              (item.name === draft.name.trim() ||
                item.identifier === draft.identifier.trim()),
          );
          setConflicts(matches);
          if (!matches.length)
            save(createImportedSkill(draft, skill?.id || crypto.randomUUID()));
        }}
      >
        <div
          className="skill-import-method"
          role="group"
          aria-label="Skill 导入方式"
        >
          <button
            type="button"
            aria-pressed={draft.method === "local"}
            onClick={() => update("method", "local")}
          >
            本地文件
          </button>
          <button
            type="button"
            aria-pressed={draft.method === "repository"}
            onClick={() => update("method", "repository")}
          >
            Git 仓库
          </button>
        </div>
        {draft.method === "local" ? (
          <div className="skill-import-source">
            <strong>选择 Skill 包</strong>
            <p>Markdown、ZIP 或完整文件夹</p>
            <div className="skill-import-pickers">
              <label>
                选择文件
                <input
                  aria-label="选择 Skill 文件"
                  type="file"
                  accept=".md,.zip"
                  multiple
                  onChange={(event) =>
                    update("files", Array.from(event.target.files))
                  }
                />
              </label>
              <label>
                选择文件夹
                <input
                  aria-label="选择 Skill 文件夹"
                  type="file"
                  webkitdirectory=""
                  multiple
                  onChange={(event) =>
                    update("files", Array.from(event.target.files))
                  }
                />
              </label>
            </div>
            {draft.files.length > 0 && (
              <div
                className="skill-import-manifest"
                aria-label="待导入文件清单"
              >
                <span>{draft.files.length} 个文件</span>
                <ul>
                  {draft.files.map((file) => (
                    <li key={file.webkitRelativePath || file.name}>
                      <code>{file.webkitRelativePath || file.name}</code>
                      <small>{Math.ceil(file.size / 1024)} KB</small>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="skill-import-source skill-import-fields">
            <label>
              仓库地址
              <input
                aria-label="Skill 仓库地址"
                value={draft.url}
                onChange={(event) => update("url", event.target.value)}
                placeholder="https://github.com/owner/repository"
              />
            </label>
            <div className="skill-import-metadata">
              <label>
                版本 / 分支
                <input
                  aria-label="Skill 仓库版本"
                  value={draft.ref}
                  onChange={(event) => update("ref", event.target.value)}
                  placeholder="默认分支"
                />
              </label>
              <label>
                子目录
                <input
                  aria-label="Skill 仓库子目录"
                  value={draft.path}
                  onChange={(event) => update("path", event.target.value)}
                  placeholder="仓库根目录"
                />
              </label>
            </div>
          </div>
        )}
        <div className="skill-import-metadata skill-import-fields">
          <label>
            Skill 名称
            <input
              aria-label="导入 Skill 名称"
              value={draft.name}
              maxLength={40}
              onChange={(event) => update("name", event.target.value)}
              placeholder="在库中显示的名称"
            />
          </label>
          <label>
            Skill 标识
            <input
              aria-label="导入 Skill 标识"
              value={draft.identifier}
              maxLength={64}
              onChange={(event) => update("identifier", event.target.value)}
              placeholder="my-skill"
            />
          </label>
        </div>
        <div className="skill-import-status">
          <span className="status-dot muted" />
          {canImport ? "保存来源后校验导入内容" : "待导入 · 导入服务未连接"}
        </div>
        {conflicts.length > 0 && (
          <section className="skill-conflict" aria-label="Skill 替换预览">
            <h3>名称或标识已存在</h3>
            {conflicts.map((item) => (
              <p key={item.id}>
                现有：{item.name} / {item.identifier} · 修订 {item.revision}
              </p>
            ))}
            <p>
              新来源：{draft.name} / {draft.identifier} ·{" "}
              {draft.method === "repository"
                ? draft.url
                : `${draft.files.length} 个文件`}
            </p>
            <p>替换将移除会话中的选择，保留历史研究快照。新来源须重新导入。</p>
            <div className="skill-detail-actions">
              <button
                type="button"
                className="button secondary"
                onClick={close}
              >
                取消导入
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setConflicts([]);
                  setError("请修改名称或标识后重新提交。");
                }}
              >
                返回改名
              </button>
              {conflicts.length === 1 && !skill && (
                <button
                  type="button"
                  className="button primary"
                  onClick={() =>
                    save(createImportedSkill(draft, conflicts[0].id))
                  }
                >
                  确认替换「{conflicts[0].name}」
                </button>
              )}
            </div>
          </section>
        )}
        {error && (
          <p className="skill-field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <span>文件与来源仅保留在本次会话</span>
          <button className="button primary" type="submit">
            {skill ? "保存来源" : "添加到 Skill 库"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
