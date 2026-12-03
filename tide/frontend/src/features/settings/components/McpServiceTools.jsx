import { useState } from "react";
import { useMcpTools } from "../model/McpToolsContext";
import { schemaIssue, toolKey } from "../model/mcpTools";
import { failureMessages } from "../../../shared/lib/readResource";
import { ConnectionFeedback } from "./ConnectionStatus.jsx";
import McpCallHistory from "./McpCallHistory.jsx";

export default function McpServiceTools({ service, taskNavigation }) {
  const [tab, setTab] = useState("tools");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const mcp = useMcpTools();
  const state = mcp.states[service.id];
  const options = mcp.options.filter(
    (option) => option.ref.serviceId === service.id,
  );
  const filtered = options.filter(({ tool }) =>
    `${tool.id} ${tool.name} ${tool.description}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const selected =
    filtered.find(({ tool }) => tool.id === selectedId) || filtered[0];
  const tool = selected?.tool;
  const issue = tool ? schemaIssue(tool.inputSchema) : "";
  return (
    <section className="mcp-tool-workspace">
      <div className="mcp-detail-tabs" role="tablist" aria-label="MCP 详情视图">
        {[
          ["tools", "工具"],
          ["authorization", "授权"],
          ["diagnostics", "诊断与调用"],
        ].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "tools" && (
        <div role="tabpanel" aria-label="MCP 工具">
          <div className="mcp-tools-toolbar">
            <strong>{options.length} 个工具</strong>
            <button
              className="button secondary"
              disabled={!mcp.canLoad(service.id) || state?.status === "loading"}
              onClick={() => mcp.load(service.id)}
            >
              {state?.status === "loading"
                ? "读取中…"
                : state?.status === "ready"
                  ? "刷新工具"
                  : "读取工具"}
            </button>
          </div>
          {state?.status === "failed" && (
            <p role="alert">读取失败：{failureMessages[state.error]}</p>
          )}
          {state?.status === "loading" && (
            <p role="status">正在读取工具目录…</p>
          )}
          {state?.status === "ready" && state.directory.isSample && (
            <p className="mcp-sample-label">工具目录样例</p>
          )}
          {state?.status !== "ready" && state?.status !== "loading" && (
            <div className="mcp-detail-empty">
              <h4>尚未读取工具列表</h4>
              <p>
                {mcp.hasLoader ? "连接服务后读取工具。" : "工具目录服务未连接"}
              </p>
            </div>
          )}
          {state?.status === "ready" && (
            <>
              <input
                className="mcp-tool-search"
                aria-label="搜索 MCP 工具"
                value={query}
                placeholder="搜索工具名称、ID 或用途"
                onChange={(event) => setQuery(event.target.value)}
              />
              {filtered.length ? (
                <div className="mcp-tool-browser">
                  <div className="mcp-tool-list" aria-label="MCP 工具列表">
                    {filtered.map((option) => (
                      <button
                        key={option.tool.id}
                        aria-pressed={tool.id === option.tool.id}
                        onClick={() => setSelectedId(option.tool.id)}
                      >
                        <strong>{option.tool.name}</strong>
                        <code>{option.tool.id}</code>
                        <small>{option.blocked || "每次询问"}</small>
                      </button>
                    ))}
                  </div>
                  <article
                    className="mcp-tool-detail"
                    aria-label="MCP 工具详情"
                  >
                    <h4>{tool.name}</h4>
                    <p>{tool.description}</p>
                    <div className="mcp-tool-tags">
                      <span>{service.name}</span>
                      <code>{tool.id}</code>
                      <span>{tool.version}</span>
                    </div>
                    <p>
                      影响声明：
                      {tool.readOnlyHint === null
                        ? "未知"
                        : tool.readOnlyHint
                          ? "服务声明只读"
                          : "可能写入"}{" "}
                      · 每次调用仍需批准
                    </p>
                    {selected.blocked && (
                      <p className="mcp-tool-blocked">{selected.blocked}</p>
                    )}
                    <div className="mcp-tool-policy">
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.policy.enabled}
                          onChange={(event) =>
                            mcp.setToolPolicy(toolKey(selected.ref), {
                              enabled: event.target.checked,
                            })
                          }
                        />
                        启用工具 {tool.name}
                      </label>
                      <label>
                        工具授权
                        <select
                          value={selected.policy.authorization}
                          onChange={(event) =>
                            mcp.setToolPolicy(toolKey(selected.ref), {
                              authorization: event.target.value,
                            })
                          }
                        >
                          <option value="ask">每次询问</option>
                          <option value="deny">拒绝</option>
                        </select>
                      </label>
                      <label>
                        使用范围
                        <select
                          value={selected.policy.scope}
                          onChange={(event) =>
                            mcp.setToolPolicy(toolKey(selected.ref), {
                              scope: event.target.value,
                            })
                          }
                        >
                          <option value="selected">仅选择它的对话</option>
                          <option value="all">所有对话</option>
                        </select>
                      </label>
                    </div>
                    <details open>
                      <summary>输入参数结构</summary>
                      {issue && <p role="status">{issue}，暂不可选择。</p>}
                      <pre>{JSON.stringify(tool.inputSchema, null, 2)}</pre>
                    </details>
                    <details>
                      <summary>返回示例</summary>
                      <pre>
                        {tool.outputExample === null
                          ? "服务未提供返回示例"
                          : JSON.stringify(tool.outputExample, null, 2)}
                      </pre>
                    </details>
                  </article>
                </div>
              ) : (
                <div className="mcp-detail-empty">
                  <h4>{query ? "没有匹配的工具" : "服务未提供工具"}</h4>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {tab === "authorization" && (
        <div
          role="tabpanel"
          aria-label="MCP 授权"
          className="mcp-authorization"
        >
          <h4>服务级授权</h4>
          <p>拒绝后，该服务的所有工具均不可用于对话。</p>
          <label>
            默认策略
            <select
              aria-label="服务授权策略"
              value={mcp.servicePolicies[service.id] || "ask"}
              onChange={(event) =>
                mcp.setServiceAuthorization(service.id, event.target.value)
              }
            >
              <option value="ask">每次询问</option>
              <option value="deny">拒绝</option>
            </select>
          </label>
          <h4>单次批准</h4>
          <p>
            每次调用须确认工具、参数和影响范围。只读声明不会自动授权；批准不延续到下一次调用。
          </p>
          <h4>对话范围</h4>
          <p>
            新工具默认仅在选择它的对话中可用，可在工具详情调整。停用、禁用或拒绝授权会移除已有选择。
          </p>
        </div>
      )}
      {tab === "diagnostics" && (
        <div role="tabpanel" aria-label="MCP 诊断与调用">
          <ConnectionFeedback id={`mcp:${service.id}`} />
          <McpCallHistory
            serviceId={service.id}
            taskNavigation={taskNavigation}
          />
        </div>
      )}
    </section>
  );
}
