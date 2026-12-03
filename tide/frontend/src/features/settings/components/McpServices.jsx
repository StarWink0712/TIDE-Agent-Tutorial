import { useState } from "react";
import { usePreferences } from "../model/PreferencesContext";
import McpEditor from "./McpEditor.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import {
  ConnectionBadge,
  ConnectionCheck,
  ConnectionFeedback,
} from "./ConnectionStatus.jsx";
import { useSearchParams } from "react-router-dom";
import McpServiceTools from "./McpServiceTools.jsx";
import McpCallHistory from "./McpCallHistory.jsx";

export default function McpServices({ taskNavigation }) {
  const {
    mcpServices: services,
    saveMcpService,
    removeMcpService,
    toggleMcpService,
  } = usePreferences();
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("service");
  const setSelectedId = (id) => setParams({ section: "mcp", service: id });
  const selected =
    services.find((item) => item.id === selectedId) || services[0];
  return (
    <section className="mcp-services" aria-label="MCP 服务管理">
      <header className="mcp-services-heading">
        <div>
          <span className="eyebrow">MCP CONNECTIONS</span>
          <h2>
            外部工具服务 <span className="count">{services.length}</span>
          </h2>
          <p>统一管理服务地址、认证方式和可用工具。</p>
        </div>
        <div className="mcp-detail-actions">
          <button
            className="button secondary"
            onClick={() => setHistoryOpen(true)}
          >
            全部调用记录
          </button>
          <button
            className="button primary"
            onClick={() => setEditor({ service: null })}
          >
            <Icon name="plus" size={16} />
            添加 MCP 服务
          </button>
        </div>
      </header>
      {!services.length ? (
        <div className="mcp-empty panel">
          <Icon name="plug" size={36} />
          <h3>还没有 MCP 服务</h3>
          <p>添加服务地址后，在这里管理连接与工具。</p>
          <button
            className="button secondary"
            onClick={() => setEditor({ service: null })}
          >
            添加第一个服务
          </button>
        </div>
      ) : (
        <div className="mcp-layout">
          <aside className="mcp-directory panel" aria-label="MCP 服务列表">
            {services.map((service) => (
              <button
                key={service.id}
                aria-pressed={selected.id === service.id}
                onClick={() => setSelectedId(service.id)}
              >
                <Icon name="plug" size={19} />
                <span>
                  <strong>{service.name}</strong>
                  <small>
                    <ConnectionBadge id={`mcp:${service.id}`} />
                  </small>
                </span>
              </button>
            ))}
          </aside>
          <div className="mcp-details panel" aria-label="MCP 服务详情">
            <header>
              <div>
                <h3>{selected.name}</h3>
                <span className="mcp-status">
                  <ConnectionBadge id={`mcp:${selected.id}`} />
                </span>
              </div>
              <div className="mcp-detail-actions">
                <button
                  className="text-button"
                  onClick={() => setEditor({ service: selected })}
                >
                  编辑
                </button>
                <button
                  className="text-button"
                  onClick={() => setDeleting(selected)}
                >
                  删除
                </button>
              </div>
            </header>
            <details className="mcp-config-summary">
              <summary>
                连接配置 · Streamable HTTP ·{" "}
                {selected.auth === "bearer" ? "Bearer Token" : "无需认证"}
              </summary>
              <dl>
                <div>
                  <dt>服务地址</dt>
                  <dd>{selected.url}</dd>
                </div>
                <div>
                  <dt>协议</dt>
                  <dd>Streamable HTTP</dd>
                </div>
                <div>
                  <dt>认证</dt>
                  <dd>
                    {selected.auth === "bearer" ? "Bearer Token" : "无需认证"}
                  </dd>
                </div>
              </dl>
            </details>
            <ConnectionFeedback id={`mcp:${selected.id}`} />
            <div className="mcp-connection-controls">
              <label>
                <input
                  type="checkbox"
                  aria-label={`启用 MCP ${selected.name}`}
                  checked={selected.enabled}
                  onChange={() => toggleMcpService(selected.id)}
                />
                启用配置
              </label>
              <ConnectionCheck id={`mcp:${selected.id}`} />
            </div>
            <McpServiceTools
              key={selected.id}
              service={selected}
              taskNavigation={taskNavigation}
            />
          </div>
        </div>
      )}
      {editor && (
        <McpEditor
          service={editor.service}
          services={services}
          close={() => setEditor(null)}
          save={(service) => {
            saveMcpService(service);
            setSelectedId(service.id);
            setEditor(null);
          }}
        />
      )}
      {historyOpen && (
        <Modal
          title="全部 MCP 调用记录"
          className="mcp-history-dialog"
          close={() => setHistoryOpen(false)}
        >
          <McpCallHistory taskNavigation={taskNavigation} />
        </Modal>
      )}
      {deleting && (
        <Modal
          title="删除 MCP 服务"
          close={() => setDeleting(null)}
          closeLabel="取消删除 MCP 服务"
        >
          <p className="modal-description">
            删除「{deleting.name}
            」的连接配置？会话中的工具选择将移除，历史调用记录保留。
          </p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={() => {
                removeMcpService(deleting.id);
                setDeleting(null);
              }}
            >
              确认删除服务
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
