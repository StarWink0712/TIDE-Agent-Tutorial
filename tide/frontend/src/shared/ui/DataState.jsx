import { failureMessages } from "../lib/readResource";
import "../styles/data-state.css";

export function statusTime(value) {
  return value
    ? new Date(value).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false,
      })
    : "尚无记录";
}

export default function DataState({
  resource,
  empty = false,
  title = "数据",
  emptyMessage = `暂无${title}`,
  unavailable = `${title}尚未连接`,
  placeholder,
  configure,
  sessionNotice = "banner",
  children,
}) {
  const { packet, pending, error, failedAt, retry } = resource;
  const blocking = !packet;
  let message = "";
  if (pending) message = blocking ? `正在加载${title}` : `正在重新获取${title}`;
  else if (error) message = failureMessages[error];
  else if (!packet) message = unavailable;
  else if (packet.freshness === "waiting") message = "已连接，等待首批数据";
  else if (empty) message = emptyMessage;
  else if (packet.session === "closed") message = "休市中";
  else if (packet.freshness === "stale") message = "数据已过期";
  else if (packet.session === "no-updates") message = "暂无新行情";
  const retained =
    !!packet && (pending || !!error || packet.freshness === "stale");
  const quietSession =
    sessionNotice === "footer" &&
    !blocking &&
    !empty &&
    !pending &&
    !error &&
    !packet.partial &&
    packet.freshness === "fresh" &&
    ["closed", "no-updates"].includes(packet.session);
  const notice = (message || packet?.partial) && (
    <div
      className={`data-state-notice ${error || packet?.freshness === "stale" ? "data-state-warning" : ""} ${quietSession ? "data-state-session-footer" : ""}`}
      role={error && !pending ? "alert" : "status"}
      title={
        quietSession
          ? `最后报价时间 ${statusTime(packet.updatedAt)}`
          : undefined
      }
    >
      <div>
        <strong>{message || "部分数据缺失"}</strong>
        {packet?.partial && message && <span>部分数据缺失</span>}
        {retained && (
          <span>保留上次数据 · 最后更新 {statusTime(packet.updatedAt)}</span>
        )}
        {packet?.session === "closed" && !retained && !quietSession && (
          <span>可继续查看历史数据 · {statusTime(packet.updatedAt)}</span>
        )}
        {error && (
          <details>
            <summary>错误详情</summary>
            <p>
              {title} · {error} · {statusTime(failedAt)}
            </p>
          </details>
        )}
      </div>
      <div className="data-state-actions">
        {retry && (
          <button
            className={quietSession ? "text-button" : "button secondary"}
            disabled={pending}
            onClick={retry}
          >
            {pending ? "正在获取…" : "重新获取"}
          </button>
        )}
        {configure && (!packet || error) && (
          <button className="text-button" onClick={configure}>
            连接设置
          </button>
        )}
      </div>
    </div>
  );
  return (
    <div
      className={`data-state ${blocking || empty ? "data-state-blocking" : ""}`}
      aria-busy={pending}
    >
      {!quietSession && notice}
      {!blocking && !empty && children}
      {blocking && placeholder}
      {quietSession && notice}
    </div>
  );
}
