import { usePreferences } from "../model/PreferencesContext";
import { ConnectionBadge } from "./ConnectionStatus.jsx";
import { useMcpTools } from "../model/McpToolsContext";
import { toolKey } from "../model/mcpTools";
export default function McpConnectionSummary({ manage, selected, toggle }) {
  const { mcpServices } = usePreferences();
  const { options } = useMcpTools();
  const availableCount = options.filter((option) => !option.blocked).length;
  return (
    <div className="assistant-tool-note">
      <span className="eyebrow">MCP CONNECTIONS</span>
      <h3>MCP 工具</h3>
      <p>
        {mcpServices.length
          ? availableCount
            ? `${availableCount} 个工具可选，每次调用询问。`
            : `已配置 ${mcpServices.length} 个服务，尚无可用工具。`
          : "暂无已配置的 MCP 服务。"}
      </p>
      {mcpServices.map((service) => (
        <div className="assistant-mcp-status" key={service.id}>
          <span>{service.name}</span>
          <ConnectionBadge id={`mcp:${service.id}`} />
        </div>
      ))}
      <div className="assistant-mcp-tools">
        {options.map((option) => (
          <label key={toolKey(option.ref)}>
            <input
              type="checkbox"
              checked={
                !option.blocked &&
                (option.policy.scope === "all" ||
                  selected.some((ref) => toolKey(ref) === toolKey(option.ref)))
              }
              disabled={!!option.blocked || option.policy.scope === "all"}
              onChange={() => toggle(option.ref)}
              aria-label={`选择工具 ${option.serviceName} / ${option.tool.name}`}
            />
            <span>
              <strong>{option.tool.name}</strong>
              <small>
                {option.serviceName} · {option.tool.version}
              </small>
              <small>
                {option.blocked ||
                  (option.policy.scope === "all"
                    ? "所有对话 · 每次询问"
                    : "每次询问")}
                {option.isSample && " · 样例"}
              </small>
            </span>
          </label>
        ))}
      </div>
      <button className="text-button" onClick={manage}>
        管理 MCP 服务
      </button>
    </div>
  );
}
