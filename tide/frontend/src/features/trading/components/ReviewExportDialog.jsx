import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import { useTrading } from "../model/TradingContext";
import { useReview } from "../model/ReviewContext";
import { reviewExport } from "../model/review";

export default function ReviewExportDialog({
  history,
  scope,
  productName,
  close,
}) {
  const { activeAccount } = useTrading();
  const { notes } = useReview();
  const [options, setOptions] = useState({
    days: true,
    trades: true,
    notes: false,
    masked: true,
  });
  const [error, setError] = useState("");
  const payload = reviewExport(activeAccount, history, scope, notes, options);
  return (
    <Modal title="导出复盘" close={close} className="trading-account-editor">
      <p className="trading-caption">
        {scope.start} 至 {scope.end} · {productName || "全部品种"}
      </p>
      <div className="trading-checks">
        {[
          ["days", "每日资金与费用"],
          ["trades", "成交明细"],
          ["notes", "包含复盘备注"],
          ["masked", "账户标识脱敏"],
        ].map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              disabled={key === "notes" && !options.trades}
              checked={options[key]}
              onChange={(e) =>
                setOptions({ ...options, [key]: e.target.checked })
              }
            />
            {label}
          </label>
        ))}
      </div>
      <pre className="trading-export-preview" aria-label="导出内容预览">
        {JSON.stringify(payload, null, 2)}
      </pre>
      {error && (
        <p className="trading-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-footer">
        <button className="button secondary" onClick={close}>
          取消
        </button>
        <button
          className="button primary"
          disabled={!options.days && !options.trades}
          onClick={() => {
            try {
              downloadText(
                `trade-review-${scope.start}-${scope.end}.json`,
                JSON.stringify(payload, null, 2),
                "application/json",
              );
              close();
            } catch {
              setError("导出失败，请检查浏览器下载设置后重试。");
            }
          }}
        >
          下载 JSON
        </button>
      </div>
    </Modal>
  );
}
