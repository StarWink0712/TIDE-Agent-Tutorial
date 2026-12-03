import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";

export default function LayoutTools({ layout, change }) {
  const storage = useLocalConfig();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const save = async (next) =>
    setError((await change(next)) ? "" : "布局未保存，请检查工作区存储。");
  return (
    <>
      <button className="button secondary" onClick={() => setOpen(true)}>
        布局 · {layout.count} 图
      </button>
      {open && (
        <Modal title="图表布局" close={() => setOpen(false)}>
          <div
            className="chart-layout-options"
            role="group"
            aria-label="图表数量"
          >
            {[
              [1, "单图"],
              [2, "双图"],
              [4, "四图"],
            ].map(([count, title]) => (
              <button
                key={count}
                className={`button secondary ${layout.count === count ? "selected" : ""}`}
                aria-pressed={layout.count === count}
                disabled={storage.pending || storage.blocked}
                onClick={() =>
                  save({
                    ...layout,
                    count,
                    activeId: layout.panes
                      .slice(0, count)
                      .some((pane) => pane.id === layout.activeId)
                      ? layout.activeId
                      : "pane-1",
                  })
                }
              >
                {title}
              </button>
            ))}
          </div>
          <div className="chart-link-options">
            <label>
              <input
                type="checkbox"
                checked={layout.linkSymbol}
                disabled={storage.pending || storage.blocked}
                onChange={(event) => {
                  const symbol = layout.panes.find(
                    (pane) => pane.id === layout.activeId,
                  ).symbol;
                  save({
                    ...layout,
                    linkSymbol: event.target.checked,
                    panes: layout.panes.map((pane) => ({
                      ...pane,
                      symbol: event.target.checked ? symbol : pane.symbol,
                    })),
                  });
                }}
              />
              联动合约
            </label>
            <label>
              <input
                type="checkbox"
                checked={layout.linkTime}
                disabled={storage.pending || storage.blocked}
                onChange={(event) =>
                  save({ ...layout, linkTime: event.target.checked })
                }
              />
              联动时间位置
            </label>
          </div>
          {error && (
            <p className="chart-tool-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button className="button primary" onClick={() => setOpen(false)}>
              完成
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
