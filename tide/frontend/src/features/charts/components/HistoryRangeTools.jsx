import { useState } from "react";
import { historyRangeInputTime } from "../model/HistoryRange";

export default function HistoryRangeTools({ range, period, onLoaded }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  if (!range.available) return null;
  if (!range.supported)
    return <p className="chart-tool-notice">此图表周期不支持区间查询。</p>;
  const inputType =
    { 月K: "month", 年K: "number", 周K: "date" }[period] || "datetime-local";
  return (
    <div className="chart-range-tools">
      <form
        aria-label="历史区间查询"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await range.query({
            start: historyRangeInputTime(start, period),
            end: historyRangeInputTime(end, period),
          });
          if (result) onLoaded(result);
        }}
      >
        <label>
          开始
          <input
            type={inputType}
            aria-label="区间开始时间"
            value={start}
            required
            disabled={range.pending}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          结束（不含）
          <input
            type={inputType}
            aria-label="区间结束时间"
            value={end}
            required
            disabled={range.pending}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <button className="button secondary" disabled={range.pending}>
          {range.pending ? "查询中…" : "查询区间"}
        </button>
        {range.pending && (
          <button type="button" className="text-button" onClick={range.cancel}>
            取消查询
          </button>
        )}
      </form>
      {range.error && (
        <p role="alert" className="chart-tool-error">
          {range.error}
        </p>
      )}
    </div>
  );
}
