import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import ContentPane from "./ContentPane";
import Icon from "../../../shared/ui/Icon.jsx";
import { useAssistantContent } from "../model/useAssistantContent";
import { type ContentVersion, type WatchboardBody } from "../model/content";
import { useWorkspaceLayout } from "../../../shared/ui/WorkspaceLayoutContext";
import PanelResizeHandle, {
  usePanelWidth,
} from "../../../shared/ui/PanelResizeHandle";
import { panelLimits } from "../../../shared/ui/workspaceLayout";

export interface ContentRenderers {
  renderBoard: (body: WatchboardBody, id: string) => ReactNode;
  renderBoardEditor: (
    initial: WatchboardBody | undefined,
    title: string,
    save: (title: string, body: WatchboardBody) => Promise<void>,
    close: () => void,
    prefillSymbols?: string[],
  ) => ReactNode;
}
export default function ContentWorkspace({
  conversationId,
  children,
  rail,
  renderBoard,
  renderBoardEditor,
}: ContentRenderers & {
  conversationId: string;
  children: (railToggle: ReactNode) => ReactNode;
  rail: ReactNode;
}) {
  const content = useAssistantContent(conversationId);
  const panels = useWorkspaceLayout();
  const [railOverlay, setRailOverlay] = useState(false);
  const contentSize = usePanelWidth(
    panels.layout.contentWidth,
    (contentWidth) => panels.change({ contentWidth }),
  );
  const railSize = usePanelWidth(
    panels.layout.conversationWidth,
    (conversationWidth) => panels.change({ conversationWidth }),
  );
  const [params, setParams] = useSearchParams();
  const [editing, setEditor] = useState<{
    id?: string;
    version?: ContentVersion;
  } | null>(null);
  const editor = params.get("create") === "watchboard" ? {} : editing;
  const prefillSymbols =
    params.get("create") === "watchboard"
      ? (params.get("symbols") ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 16)
      : [];
  const closeEditor = () => {
    setEditor(null);
    if (params.has("create") || params.has("symbols")) {
      const next = new URLSearchParams(params);
      next.delete("create");
      next.delete("symbols");
      setParams(next, { replace: true });
    }
  };
  const [error, setError] = useState("");
  const split = useRef<HTMLDivElement>(null);
  const active = content.active;
  const visible = !!active && content.view.mode !== "hidden";
  const expanded = visible && content.view.mode === "expanded";
  const showRail = visible ? railOverlay : panels.layout.conversationOpen;
  const splitStyle: CSSProperties & {
    "--content-width": string;
    "--conversation-width": string;
  } = {
    "--content-width": `${contentSize.width}%`,
    "--conversation-width": `${railSize.width}px`,
  };
  return (
    <section
      className="assistant-content-workspace"
      aria-label="Agent 对话工作区"
    >
      {error && (
        <p role="alert" className="assistant-content-error">
          {error}
          <button className="text-button" onClick={() => setError("")}>
            关闭
          </button>
        </p>
      )}
      <div
        ref={split}
        className={`assistant-content-layout ${visible ? "with-content" : ""} ${expanded ? "content-expanded" : ""} ${showRail ? "with-rail" : ""}`}
        style={splitStyle}
      >
        {showRail && (
          <>
            <div
              className={`assistant-content-rail ${visible ? "overlay" : ""}`}
            >
              {rail}
              {visible && (
                <button
                  className="text-button"
                  onClick={() => setRailOverlay(false)}
                >
                  收起列表
                </button>
              )}
            </div>
            {!visible && (
              <PanelResizeHandle
                label="调整对话列表宽度"
                value={railSize.width}
                min={panelLimits.conversationWidth[0]}
                max={panelLimits.conversationWidth[1]}
                disabled={panels.disabled}
                {...railSize}
              />
            )}
          </>
        )}
        <div className="assistant-content-chat" hidden={expanded}>
          {children(
            <button
              className="icon-button"
              aria-label="切换对话列表"
              aria-pressed={showRail}
              title="对话列表"
              disabled={!visible && panels.disabled}
              onClick={() =>
                visible
                  ? setRailOverlay(!railOverlay)
                  : panels.change({
                      conversationOpen: !panels.layout.conversationOpen,
                    })
              }
            >
              <Icon name="panel" size={17} />
            </button>,
          )}
        </div>
        {visible && (
          <>
            {!expanded && (
              <PanelResizeHandle
                label="调整内容区宽度"
                value={contentSize.width}
                min={panelLimits.contentWidth[0]}
                max={panelLimits.contentWidth[1]}
                reverse
                percentOf={split}
                disabled={panels.disabled}
                {...contentSize}
              />
            )}
            <ContentPane
              key={active.id}
              content={content}
              renderBoard={renderBoard}
              onEdit={setEditor}
              onError={setError}
            />
          </>
        )}
      </div>
      {editor &&
        renderBoardEditor(
          editor.version?.body.kind === "watchboard"
            ? editor.version.body
            : undefined,
          editor.version?.title ?? "自选行情看板",
          async (title, body) => {
            if (editor.id && editor.version)
              await content.revise(
                editor.id,
                editor.version.revision,
                title,
                body,
              );
            else await content.publish(title, body);
            closeEditor();
          },
          closeEditor,
          editor.id ? undefined : prefillSymbols,
        )}
    </section>
  );
}
