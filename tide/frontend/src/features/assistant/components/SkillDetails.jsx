import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import { failureMessages } from "../../../shared/lib/readResource";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { exportSkill, skillAvailability } from "../model/skillDetails";

export default function SkillDetails({ skill, close }) {
  const { skillImports } = useAgentWorkspace();
  const state = skillImports.states[skill.id];
  const [exporting, setExporting] = useState(false);
  const [includeBody, setIncludeBody] = useState(false);
  const [error, setError] = useState("");
  const result = state?.status === "review" ? state.result : skill.package;
  const files =
    result?.files ||
    (skill.source.kind === "local"
      ? skill.source.files.map((file) => ({
          path: file.webkitRelativePath || file.name,
          bytes: file.size,
        }))
      : []);
  return (
    <Modal
      title={skill.name}
      eyebrow="SKILL / DETAILS"
      className="skill-details-drawer"
      close={close}
      closeLabel="关闭 Skill 详情"
    >
      <div className="skill-detail-meta">
        <code>{skill.identifier}</code>
        <span>{skillAvailability(skill)}</span>
        <span>修订 {skill.revision}</span>
        {result?.isSample && (
          <span className="assistant-draft-badge">解析结果样例</span>
        )}
      </div>
      <p className="modal-description">{skill.description}</p>
      <section className="skill-detail-section">
        <h3>来源与版本</h3>
        <dl>
          <div>
            <dt>来源</dt>
            <dd>
              {skill.source.kind === "created"
                ? "自行创建"
                : skill.source.kind === "local"
                  ? "本地文件"
                  : skill.source.url || "ZIP 技能包"}
            </dd>
          </div>
          {skill.source.kind === "repository" && (
            <>
              <div>
                <dt>分支 / 引用</dt>
                <dd>{skill.source.ref || "默认分支"}</dd>
              </div>
              <div>
                <dt>子目录</dt>
                <dd>{skill.source.path || "根目录"}</dd>
              </div>
            </>
          )}
          <div>
            <dt>包版本</dt>
            <dd>{result?.version || "未提供"}</dd>
          </div>
          <div>
            <dt>提交标识</dt>
            <dd>{result?.commit || "未提供"}</dd>
          </div>
          <div>
            <dt>内容</dt>
            <dd>
              {skill.source.kind === "created"
                ? "本地指令"
                : skill.package
                  ? "导入完成"
                  : "已登记来源"}
            </dd>
          </div>
        </dl>
      </section>
      {skill.source.kind !== "created" && skill.source.kind !== "package" && (
        <section className="skill-detail-section" aria-label="Skill 导入状态">
          <h3>导入校验</h3>
          {!skillImports.canImport && <p>导入服务未连接</p>}
          {state?.status === "loading" && (
            <p role="status">正在读取并校验内容…</p>
          )}
          {state?.status === "failed" && (
            <p role="alert">导入失败：{failureMessages[state.error]}</p>
          )}
          {state?.status === "review" && (
            <p role="status">
              内容校验通过，请核对指令、文件和依赖后确认导入。
            </p>
          )}
          <div className="skill-detail-actions">
            {state?.status === "review" ? (
              <>
                <button
                  className="button secondary"
                  onClick={() => skillImports.cancel(skill.id)}
                >
                  放弃本次结果
                </button>
                <button
                  className="button primary"
                  onClick={() => skillImports.confirm(skill.id)}
                >
                  确认导入
                </button>
              </>
            ) : (
              <button
                className="button secondary"
                disabled={
                  !skillImports.canImport || state?.status === "loading"
                }
                onClick={() => skillImports.start(skill.id)}
              >
                {state?.status === "failed"
                  ? "重试导入"
                  : skill.package
                    ? "重新校验"
                    : "校验导入内容"}
              </button>
            )}
            {state?.status === "loading" && (
              <button
                className="text-button"
                onClick={() => skillImports.cancel(skill.id)}
              >
                取消校验
              </button>
            )}
          </div>
        </section>
      )}
      <section className="skill-detail-section">
        <h3>指令正文</h3>
        <pre>
          {result?.instructions || skill.instructions || "尚未导入指令"}
        </pre>
      </section>
      <section className="skill-detail-section">
        <h3>
          文件清单 <small>{files.length}</small>
        </h3>
        {files.length ? (
          <ul className="skill-detail-files">
            {files.map((file) => (
              <li key={file.path}>
                <code>{file.path}</code>
                <span>{file.bytes.toLocaleString()} B</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {skill.source.kind === "created"
              ? "指令保存在当前 Skill 中，无附加文件。"
              : "尚未读取文件清单"}
          </p>
        )}
      </section>
      <section className="skill-detail-section">
        <h3>依赖与可用性</h3>
        {result ? (
          <>
            <p>运行时：{result.runtimeReady ? "已就绪" : "未就绪"}</p>
            {result.dependencies.length ? (
              <ul>
                {result.dependencies.map((dependency) => (
                  <li key={dependency.id}>
                    <strong>{dependency.name}</strong> ·{" "}
                    {dependency.status === "ready"
                      ? "已就绪"
                      : dependency.status === "missing"
                        ? "缺少依赖"
                        : "待检查"}
                    <p>{dependency.detail}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>未声明外部依赖</p>
            )}
          </>
        ) : (
          <p>
            {skill.source.kind === "created"
              ? "使用当前指令，无包依赖声明。"
              : "导入后查看依赖"}
          </p>
        )}
      </section>
      <button
        className="button secondary"
        onClick={() => setExporting(!exporting)}
      >
        导出 Skill
      </button>
      {exporting && (
        <section className="skill-detail-section" aria-label="Skill 导出确认">
          <p>导出名称、标识、用途及版本。不包含来源地址和服务配置。</p>
          <label>
            <input
              type="checkbox"
              checked={includeBody}
              onChange={(event) => setIncludeBody(event.target.checked)}
            />
            包含指令正文
          </label>
          <details>
            <summary>查看导出内容</summary>
            <pre>{exportSkill(skill, includeBody)}</pre>
          </details>
          {error && <p role="alert">{error}</p>}
          <button
            className="button primary"
            onClick={() => {
              try {
                downloadText(
                  `${skill.identifier}.json`,
                  exportSkill(skill, includeBody),
                  "application/json",
                );
                setExporting(false);
              } catch {
                setError("导出失败，请重试。");
              }
            }}
          >
            下载 Skill 文件
          </button>
        </section>
      )}
    </Modal>
  );
}
