// 学习入口：第 07 章。publish_content 保存的内容最终在此按 kind 分发：
// watchboard 交给既有行情组件，code 当文本显示，document 交给 Markdown/文本渲染器。
// 模型生成的是受约束的数据，不会因为回复一段 JS 就直接在页面里执行。
// readingRevision 决定正在看哪一版；“恢复”会创建新版本，不删除中间历史。
import { useState, type ReactNode } from "react";
import AssistantMarkdown from "./AssistantMarkdown";
import Icon from "../../../shared/ui/Icon.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import {
  latestContent,
  type ContentVersion,
  type WatchboardBody,
} from "../model/content";
import type { useAssistantContent } from "../model/useAssistantContent";

export default function ContentPane({
  content,
  renderBoard,
  onEdit,
  onError,
}: {
  content: ReturnType<typeof useAssistantContent>;
  renderBoard: (body: WatchboardBody, id: string) => ReactNode;
  onEdit: (editor: { id: string; version: ContentVersion }) => void;
  onError: (message: string) => void;
}) {
  const [readingRevision, setReadingRevision] = useState<{
    id: string;
    revision: number;
  } | null>(null);
  const active = content.active;
  if (!active) return null;
  const current = latestContent(active);
  const shown =
    active.versions.find(
      (version) =>
        readingRevision?.id === active.id &&
        version.revision === readingRevision.revision,
    ) ?? current;

  const expanded = content.view.mode === "expanded";
  const select = (id: string) => {
    content.open(id);
    setReadingRevision(null);
  };
  return (
    <aside className="assistant-content-pane panel" aria-label="内容工作区">
      <div className="assistant-content-pane-top">
        <div
          className="assistant-content-tabs"
          role="tablist"
          aria-label="打开的内容"
        >
          {content.view.openIds.map((id) => {
            const item = content.items.find((item) => item.id === id);
            if (!item) return null;
            const version = latestContent(item);
            return (
              <div key={id} className={id === active.id ? "active" : ""}>
                <button
                  role="tab"
                  aria-selected={id === active.id}
                  aria-controls="assistant-content-panel"
                  id={`content-tab-${id}`}
                  title={version.title}
                  onClick={() => select(id)}
                >
                  <Icon
                    name={version.body.kind === "watchboard" ? "grid" : "book"}
                    size={14}
                  />
                  {version.title}
                </button>
                <button
                  className="icon-button"
                  aria-label={`关闭内容 ${version.title}`}
                  onClick={() => content.close(id)}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })}
        </div>
        <button
          className="icon-button"
          title={expanded ? "返回分栏" : "展开内容"}
          aria-label={expanded ? "返回分栏" : "展开内容"}
          onClick={() => content.setMode(expanded ? "split" : "expanded")}
        >
          <Icon name={expanded ? "panel" : "expand"} size={16} />
        </button>
        <button
          className="icon-button"
          aria-label="收起内容"
          title="收起内容"
          onClick={() => content.setMode("hidden")}
        >
          <Icon name="panel" size={16} />
        </button>
      </div>
      {shown && current && (
        <div
          className="assistant-content-body"
          role="tabpanel"
          id="assistant-content-panel"
          aria-labelledby={`content-tab-${active.id}`}
        >
          <header className="assistant-content-heading">
            <div>
              {shown.title !== current.title && <h2>{shown.title}</h2>}
              <span>
                {shown.body.kind === "watchboard"
                  ? "行情看板"
                  : shown.body.kind === "code"
                    ? "代码文件"
                    : "文档"}{" "}
                · v{shown.revision}
              </span>
            </div>
            <div className="assistant-content-actions">
              {active.versions.length > 1 && (
                <select
                  aria-label="内容版本"
                  value={shown.revision}
                  onChange={(event) => {
                    content.link(active.id, Number(event.target.value));
                    setReadingRevision({
                      id: active.id,
                      revision: Number(event.target.value),
                    });
                  }}
                >
                  {active.versions.map((version) => (
                    <option key={version.revision} value={version.revision}>
                      v{version.revision}
                      {version.revision === current.revision ? " · 当前" : ""}
                    </option>
                  ))}
                </select>
              )}
              {shown.revision !== current.revision && (
                <button
                  className="text-button"
                  onClick={async () => {
                    try {
                      await content.revise(
                        active.id,
                        current.revision,
                        shown.title,
                        shown.body,
                      );
                      setReadingRevision(null);
                    } catch (failure) {
                      onError(
                        failure instanceof Error
                          ? failure.message
                          : "无法恢复版本。",
                      );
                    }
                  }}
                >
                  恢复此版本
                </button>
              )}
              {shown.body.kind === "watchboard" &&
                shown.revision === current.revision && (
                  <button
                    className="text-button"
                    onClick={() => onEdit({ id: active.id, version: current })}
                  >
                    <Icon name="sliders" size={14} />
                    编辑
                  </button>
                )}
              <button
                className="icon-button"
                aria-label="导出当前内容"
                title="导出当前内容"
                onClick={() => {
                  try {
                    downloadText(
                      "tide-content.json",
                      JSON.stringify(
                        {
                          schema: "tide.content.v1",
                          title: shown.title,
                          body: shown.body,
                        },
                        null,
                        2,
                      ),
                    );
                  } catch {
                    onError("下载失败，请重试。");
                  }
                }}
              >
                <Icon name="download" size={16} />
              </button>
            </div>
          </header>
          <div
            className={`assistant-content-renderer assistant-content-renderer-${shown.body.kind}`}
          >
            {shown.body.kind === "watchboard" ? (
              renderBoard(shown.body, active.id)
            ) : shown.body.kind === "code" ? (
              <pre className="assistant-content-code">
                <code>{shown.body.text}</code>
              </pre>
            ) : shown.body.format === "markdown" ? (
              <article className="assistant-content-markdown">
                <AssistantMarkdown>{shown.body.text}</AssistantMarkdown>
              </article>
            ) : (
              <article className="assistant-content-text">
                {shown.body.text}
              </article>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
