import { useState } from "react";
import { useMcpTools } from "../model/McpToolsContext";
import { exportCalls } from "../model/mcpCalls";
import { failureMessages } from "../../../shared/lib/readResource";
import { marketTime } from "../../../shared/lib/formatTime";
import { downloadText } from "../../../shared/lib/downloadText";

const labels = {
  succeeded: "已完成",
  failed: "失败",
  denied: "已拒绝",
  cancelled: "已取消",
  unknown: "结果未确认",
};
export default function McpCallHistory({
  serviceId,
  taskNavigation: navigation,
}) {
  const { history, taskNavigation: fallbackNavigation } = useMcpTools();
  const taskNavigation = navigation || fallbackNavigation;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const calls = history.filter(
    (call) =>
      (!serviceId || call.serviceId === serviceId) &&
      (!status || call.status === status) &&
      `${call.serviceName} ${call.toolName} ${call.version} ${call.task?.title || ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="mcp-call-history" aria-label="MCP 调用记录">
      <div className="mcp-tools-toolbar">
        <input
          aria-label="搜索调用记录"
          placeholder="搜索服务、工具或任务"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="调用结果筛选"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">全部结果</option>
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          className="button secondary"
          disabled={!calls.length}
          onClick={() => setExporting(!exporting)}
        >
          导出记录
        </button>
      </div>
      {calls.length ? (
        calls.map((call) => (
          <details className="mcp-call" key={call.id}>
            <summary>
              <span>
                <strong>{call.toolName}</strong>
                <small>
                  {call.serviceName} · {call.version}{" "}
                  {call.isSample && "· 调用记录样例"}
                </small>
              </span>
              <span>
                {labels[call.status]}
                {call.durationMs !== null && ` · ${call.durationMs} ms`}
                <small>{marketTime(Date.parse(call.startedAt))}</small>
              </span>
            </summary>
            <div className="mcp-call-body">
              <p>
                工具 ID：<code>{call.toolId}</code>
              </p>
              {call.errorCode && (
                <p role="status">{failureMessages[call.errorCode]}</p>
              )}
              <details open>
                <summary>输入摘要（已脱敏）</summary>
                <pre>{JSON.stringify(call.input, null, 2)}</pre>
              </details>
              <details>
                <summary>输出摘要（已脱敏）</summary>
                <pre>{JSON.stringify(call.output, null, 2)}</pre>
              </details>
              {call.task ? (
                <button
                  className="text-button"
                  disabled={!taskNavigation?.has(call.task.id)}
                  onClick={() => taskNavigation.open(call.task.id)}
                >
                  {call.task.title} ·{" "}
                  {taskNavigation?.has(call.task.id)
                    ? "查看任务"
                    : "任务记录不可用"}
                </button>
              ) : (
                <p>无关联任务</p>
              )}
            </div>
          </details>
        ))
      ) : (
        <div className="mcp-detail-empty">
          <h4>{history.length ? "没有匹配的调用" : "暂无调用记录"}</h4>
          <p>工具调用后可在这里查看输入、结果与耗时。</p>
        </div>
      )}
      {exporting && (
        <section className="mcp-export-confirm" aria-label="确认导出调用记录">
          <h4>导出当前筛选的 {calls.length} 条记录</h4>
          <p>包含服务与工具版本、脱敏输入输出、结果和耗时。</p>
          <details>
            <summary>查看导出内容</summary>
            <pre>{exportCalls(calls)}</pre>
          </details>
          {error && <p role="alert">{error}</p>}
          <div className="mcp-tools-toolbar">
            <button
              className="button secondary"
              onClick={() => setExporting(false)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={() => {
                try {
                  downloadText(
                    "tide-mcp-calls.json",
                    exportCalls(calls),
                    "application/json",
                  );
                  setExporting(false);
                } catch {
                  setError("导出失败，请重试。");
                }
              }}
            >
              下载调用记录
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
