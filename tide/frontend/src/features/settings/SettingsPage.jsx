import ProviderEditor from "./components/ProviderEditor.jsx";
import ProviderMark, { configStatus } from "./components/ProviderMark.jsx";
import { useState } from "react";
import Icon from "../../shared/ui/Icon.jsx";
import { providers, createProviderDraft } from "./model/providers.ts";
import McpServices from "./components/McpServices.jsx";
import { ConnectionBadge } from "./components/ConnectionStatus.jsx";
import { useSearchParams } from "react-router-dom";
import ThemeSwitch from "../../shared/ui/ThemeSwitch";
import { useLocalConfig } from "../../shared/lib/LocalConfig";

export default function SettingsPage({
  configs,
  defaultProvider,
  saveConfig,
  setDefaultProvider,
  showAgent,
  setShowAgent,
  compact,
  setCompact,
  theme,
  setTheme,
  resetDisplay,
  back,
  section,
  setSection,
  dataConnection,
  workspaceSettings,
  generalTools,
  taskNavigation,
  modelsError,
  modelsPersistent = false,
}) {
  const storage = useLocalConfig();
  const [params, setParams] = useSearchParams();
  const selected = providers.some((item) => item.id === params.get("provider"))
    ? params.get("provider")
    : defaultProvider || "openai";
  const setSelected = (id) => setParams({ provider: id });
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState({});
  const active = providers.find((provider) => provider.id === selected);
  const filtered = providers.filter((provider) =>
    `${provider.name} ${provider.protocol}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const defaultName = providers.find(
    (provider) => provider.id === defaultProvider,
  )?.name;
  const configuredCount = Object.keys(configs).length;
  return (
    <main className="settings-page">
      {modelsError && <p role="alert">{modelsError}</p>}
      <section className="page-heading">
        <div>
          <h1>设置</h1>
        </div>
        <button className="button secondary" onClick={back}>
          <Icon name="back" size={16} />
          返回行情
        </button>
      </section>
      <div className="settings-layout">
        <div
          className="settings-tabs"
          role="tablist"
          aria-label="设置分类"
          aria-orientation="vertical"
        >
          <button
            id="data-tab"
            role="tab"
            aria-selected={section === "data"}
            aria-controls="data-panel"
            className={section === "data" ? "active" : ""}
            onClick={() => setSection("data")}
          >
            <Icon name="chart" size={16} />
            数据服务
          </button>
          <button
            id="models-tab"
            role="tab"
            aria-selected={section === "models"}
            aria-controls="models-panel"
            className={section === "models" ? "active" : ""}
            onClick={() => setSection("models")}
          >
            <Icon name="plug" size={16} />
            模型服务
          </button>
          <button
            id="mcp-tab"
            role="tab"
            aria-selected={section === "mcp"}
            aria-controls="mcp-panel"
            className={section === "mcp" ? "active" : ""}
            onClick={() => setSection("mcp")}
          >
            <Icon name="layers" size={16} />
            MCP 服务
          </button>
          <button
            id="tools-tab"
            role="tab"
            aria-selected={section === "tools"}
            aria-controls="tools-panel"
            className={section === "tools" ? "active" : ""}
            onClick={() => setSection("tools")}
          >
            <Icon name="grid" size={16} />
            通用工具
          </button>
          <button
            id="display-tab"
            role="tab"
            aria-selected={section === "display"}
            aria-controls="display-panel"
            className={section === "display" ? "active" : ""}
            onClick={() => setSection("display")}
          >
            <Icon name="sliders" size={16} />
            显示偏好
          </button>
          <button
            id="workspace-tab"
            role="tab"
            aria-selected={section === "workspace"}
            aria-controls="workspace-panel"
            className={section === "workspace" ? "active" : ""}
            onClick={() => setSection("workspace")}
          >
            <Icon name="layers" size={16} />
            工作区与备份
          </button>
        </div>
        <div className="settings-content">
          {section === "data" && (
            <section id="data-panel" role="tabpanel" aria-labelledby="data-tab">
              {dataConnection}
            </section>
          )}
          {section === "models" && (
            <section
              id="models-panel"
              role="tabpanel"
              aria-labelledby="models-tab"
            >
              <div className="provider-summary">
                <div>
                  <span>已保存配置</span>
                  <strong>
                    {configuredCount}
                    <small>/ {providers.length} 个服务入口</small>
                  </strong>
                </div>
                <div>
                  <span>默认模型服务</span>
                  <strong className="default-summary-name">
                    {defaultName || "尚未选择"}
                  </strong>
                </div>
                <div>
                  <span>连接验证</span>
                  <strong className="unverified-summary">
                    <ConnectionBadge id={`model:${selected}`} />
                  </strong>
                </div>
              </div>
              <div className="provider-layout">
                <aside
                  className="provider-directory panel"
                  aria-label="模型厂商列表"
                >
                  <div className="panel-heading">
                    <h2>
                      模型厂商<span className="count">{providers.length}</span>
                    </h2>
                    <Icon name="grid" size={16} />
                  </div>
                  <label className="search-field">
                    <Icon name="search" size={15} />
                    <input
                      aria-label="搜索模型厂商"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="搜索厂商或协议"
                    />
                  </label>
                  <div className="provider-list">
                    {filtered.map((provider) => (
                      <button
                        key={provider.id}
                        className={`provider-option ${selected === provider.id ? "selected" : ""}`}
                        aria-pressed={selected === provider.id}
                        onClick={() => setSelected(provider.id)}
                      >
                        <ProviderMark provider={provider} />
                        <span className="provider-option-title">
                          <strong>{provider.name}</strong>
                          <small>
                            {configStatus(
                              configs[provider.id],
                              provider.protocol,
                            )}
                          </small>
                        </span>
                        {defaultProvider === provider.id ? (
                          <span className="provider-default-tag">默认</span>
                        ) : (
                          <Icon name="chevron" size={12} />
                        )}
                      </button>
                    ))}
                    {filtered.length === 0 && (
                      <div className="no-results">
                        <p>没有匹配的模型厂商</p>
                        <button
                          className="text-button"
                          onClick={() => setQuery("")}
                        >
                          清除搜索
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="provider-directory-foot">
                    <Icon name="key" size={14} />
                    <span>各厂商独立配置</span>
                  </div>
                </aside>
                <ProviderEditor
                  persistent={modelsPersistent}
                  key={active.id}
                  provider={active}
                  draft={
                    drafts[active.id] ||
                    configs[active.id] ||
                    createProviderDraft(active)
                  }
                  saved={configs[active.id]}
                  update={(draft) =>
                    setDrafts((current) => ({ ...current, [active.id]: draft }))
                  }
                  onSave={(draft) => saveConfig(active.id, draft)}
                  isDefault={defaultProvider === active.id}
                  onDefault={() => setDefaultProvider(active.id)}
                />
              </div>
            </section>
          )}
          {section === "mcp" && (
            <section id="mcp-panel" role="tabpanel" aria-labelledby="mcp-tab">
              <McpServices taskNavigation={taskNavigation} />
            </section>
          )}
          {section === "workspace" && (
            <section
              id="workspace-panel"
              role="tabpanel"
              aria-labelledby="workspace-tab"
            >
              {workspaceSettings}
            </section>
          )}
          {section === "tools" && (
            <section
              id="tools-panel"
              role="tabpanel"
              aria-labelledby="tools-tab"
            >
              {generalTools}
            </section>
          )}
          {section === "display" && (
            <section
              id="display-panel"
              role="tabpanel"
              aria-labelledby="display-tab"
              className="display-settings panel"
            >
              <header>
                <h2>工作台显示</h2>
              </header>
              <div className="setting-row">
                <strong>界面主题</strong>
                <ThemeSwitch
                  theme={theme}
                  change={setTheme}
                  disabled={
                    storage.loading || storage.pending || storage.blocked
                  }
                />
              </div>
              <div className="setting-row">
                <div>
                  <strong>研究面板</strong>
                  <p>显示或隐藏看盘页右侧研究助手</p>
                </div>
                <button
                  className={`switch ${showAgent ? "on" : ""}`}
                  role="switch"
                  aria-checked={showAgent}
                  aria-label="显示研究面板"
                  onClick={() => setShowAgent(!showAgent)}
                >
                  <span />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>紧凑列表</strong>
                  <p>缩小自选合约列表的行高</p>
                </div>
                <button
                  className={`switch ${compact ? "on" : ""}`}
                  role="switch"
                  aria-checked={compact}
                  aria-label="紧凑列表"
                  onClick={() => setCompact(!compact)}
                >
                  <span />
                </button>
              </div>
              <footer>
                <button className="text-button" onClick={resetDisplay}>
                  <Icon name="reset" size={14} />
                  恢复默认显示
                </button>
                <button className="button primary" onClick={back}>
                  返回工作台
                </button>
              </footer>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
