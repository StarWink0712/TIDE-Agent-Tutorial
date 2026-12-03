import { useState } from "react";
import { Link } from "react-router-dom";
import {
  connectionLabels,
  diagnosticSnapshot,
  useConnections,
} from "../model/ConnectionContext";
import { failureMessages } from "../../../shared/lib/readResource";
import { statusTime } from "../../../shared/ui/DataState.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { downloadText } from "../../../shared/lib/downloadText";
import "../connections.css";

export function ConnectionBadge({ id }) {
  const { states } = useConnections();
  const state = states[id];
  return (
    <span className={`connection-badge ${state?.status || "unconfigured"}`}>
      <span className="status-dot" />
      {state ? connectionLabels[state.status] : "未配置"}
    </span>
  );
}
export function ConnectionCheck({ id, disabled = false }) {
  const { states, canCheck, check } = useConnections();
  const state = states[id];
  const busy = ["connecting", "reconnecting"].includes(state?.status);
  return (
    <button
      type="button"
      className="button secondary"
      disabled={
        disabled ||
        !canCheck ||
        !state ||
        ["unconfigured", "disabled"].includes(state.status) ||
        busy
      }
      title={!canCheck ? "连接服务不可用" : undefined}
      onClick={() => check(id)}
    >
      {busy ? "正在检测…" : "测试连接"}
    </button>
  );
}
export function ConnectionFeedback({ id }) {
  const { states, services } = useConnections();
  const state = states[id];
  if (!state?.error) return null;
  const service = services.find((item) => item.id === id);
  return (
    <div className="data-state-notice data-state-warning" role="alert">
      <div>
        <strong>
          {service.name} · {failureMessages[state.error]}
        </strong>
        <details>
          <summary>错误详情</summary>
          <p>
            {state.error} · {statusTime(state.updatedAt)}
          </p>
        </details>
      </div>
      <ConnectionCheck id={id} />
    </div>
  );
}
const groups = {
  business: "基础服务",
  market: "行情数据",
  account: "交易账户",
  model: "模型服务",
  mcp: "MCP 服务",
};
const emptyGroups = {
  account: { label: "尚未添加外部交易账户", href: "/accounts" },
  model: { label: "尚未配置模型服务", href: "/settings" },
  mcp: { label: "尚未添加 MCP 服务", href: "/settings?section=mcp" },
};
export default function ConnectionStatus() {
  const { services, states } = useConnections();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const failures = Object.values(states).filter((state) => state.error).length;
  const connected = Object.values(states).filter(
    (state) => state.status === "connected",
  ).length;
  return (
    <>
      <button
        className={`connection-trigger ${failures ? "has-error" : ""}`}
        onClick={() => setOpen(true)}
        aria-label="连接状态"
      >
        <Icon name="plug" size={15} />
        <span>
          {failures
            ? `${failures} 项异常`
            : connected
              ? `${connected} 项已连接`
              : "连接状态"}
        </span>
      </button>
      {open && (
        <Modal
          title="连接与诊断"
          eyebrow="CONNECTIONS"
          close={() => {
            setOpen(false);
            setPreview(null);
          }}
          className="connection-modal"
        >
          <div className="connection-summary">
            <div>
              <b>{connected}</b>
              <span>已连接</span>
            </div>
            <div>
              <b>{failures}</b>
              <span>异常服务</span>
            </div>
          </div>
          <div className="connection-list">
            {Object.entries(groups).map(([kind, label]) => {
              const items = services.filter(
                (service) =>
                  service.kind === kind &&
                  (kind !== "model" || service.configured),
              );
              return (
                <section key={kind}>
                  <h3>
                    {label}
                    <span>{items.length}</span>
                  </h3>
                  {!items.length && (
                    <div className="connection-empty">
                      {emptyGroups[kind].label}
                      <Link
                        to={emptyGroups[kind].href}
                        onClick={() => setOpen(false)}
                      >
                        添加
                      </Link>
                    </div>
                  )}
                  {items.map((service) => {
                    const state = states[service.id];
                    return (
                      <div className="connection-row" key={service.id}>
                        <div className="connection-name">
                          <strong>{service.name}</strong>
                          <small>
                            {state.updatedAt
                              ? `更新于 ${statusTime(state.updatedAt)}`
                              : "尚未检测"}
                          </small>
                        </div>
                        <ConnectionBadge id={service.id} />
                        <div className="connection-row-actions">
                          <ConnectionCheck id={service.id} />
                          <Link
                            className="text-button"
                            to={service.href}
                            onClick={() => setOpen(false)}
                          >
                            {service.kind === "business" ? "数据服务" : "配置"}
                          </Link>
                        </div>
                        {state.error && (
                          <details className="connection-error">
                            <summary>
                              {failureMessages[state.error]}
                              {state.occurrences > 1 &&
                                ` · 已发生 ${state.occurrences} 次`}
                            </summary>
                            <p>
                              {state.error} · {statusTime(state.updatedAt)}
                            </p>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
          <footer className="connection-footer">
            <span>诊断不包含密钥、账号和请求内容</span>
            <button
              className="button secondary"
              onClick={() =>
                setPreview(
                  JSON.stringify(
                    {
                      generatedAt: new Date().toISOString(),
                      services: diagnosticSnapshot(services, states),
                    },
                    null,
                    2,
                  ),
                )
              }
            >
              预览诊断
            </button>
          </footer>
          {preview && (
            <section className="connection-export" aria-label="诊断导出预览">
              <h3>诊断导出预览</h3>
              <pre>{preview}</pre>
              <div>
                <button
                  className="text-button"
                  onClick={() => setPreview(null)}
                >
                  收起
                </button>
                <button
                  className="button primary"
                  onClick={() => downloadText("tide-diagnostics.json", preview)}
                >
                  导出诊断
                </button>
              </div>
            </section>
          )}
        </Modal>
      )}
    </>
  );
}
