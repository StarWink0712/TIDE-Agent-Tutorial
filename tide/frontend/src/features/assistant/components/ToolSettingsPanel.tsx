import { useEffect, useState } from "react";
import { useAgentTasks } from "../model/AgentTasksContext";
import type { ToolPreferences, ToolSettings } from "../model/generalTools";
import "../tools.css";

const statusLabels = {
  ready: "就绪",
  disabled: "已停用",
  unavailable: "未就绪",
  unconfigured: "待配置",
};
export default function ToolSettingsPanel() {
  const { toolServices, environment } = useAgentTasks();
  const [settings, setSettings] = useState<ToolSettings | null>(null);
  const [draft, setDraft] = useState<ToolPreferences | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!toolServices) return;
    const controller = new AbortController();
    void toolServices.readSettings(controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return;
        setSettings(value);
        setDraft(value.preferences);
        setError("");
      },
      (failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      },
    );
    return () => controller.abort();
  }, [toolServices, reload]);
  if (!toolServices)
    return (
      <section className="panel agent-tools-empty">
        请连接 Agent 服务后管理通用工具。
      </section>
    );
  const update = (changes: Partial<ToolPreferences>) => {
    setDraft((value) => value && { ...value, ...changes });
    setSaved(false);
  };
  return (
    <section className="agent-tools-settings" aria-label="通用工具设置">
      <header className="agent-tools-header">
        <div>
          <h2>通用工具</h2>
          <p>所有对话模型共用，Agent 按任务自动选择。</p>
        </div>
        <button
          className="button secondary"
          disabled={pending}
          onClick={() => setReload((value) => value + 1)}
        >
          重新读取
        </button>
      </header>
      {error && (
        <p role="alert" className="assistant-record-error">
          {error}
        </p>
      )}
      {!settings && !error && <p role="status">正在读取工具配置</p>}
      {settings && draft && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setPending(true);
            setError("");
            try {
              const next = await toolServices.saveSettings(draft);
              setSettings(next);
              setDraft(next.preferences);
              setSaved(true);
            } catch (failure) {
              setError(
                failure instanceof Error
                  ? failure.message
                  : "工具配置保存失败。",
              );
            } finally {
              setPending(false);
            }
          }}
        >
          <div className="agent-tool-grid">
            {settings.groups.map((group) => {
              const key:
                | "web_enabled"
                | "files_enabled"
                | "documents_enabled"
                | "calculation_enabled"
                | "python_enabled" = `${group.id}_enabled`;
              return (
                <section className="panel agent-tool-card" key={group.id}>
                  <header>
                    <h3>{group.title}</h3>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={`启用${group.title}`}
                        checked={draft[key]}
                        disabled={pending}
                        onChange={(event) =>
                          update({ [key]: event.target.checked })
                        }
                      />
                      启用
                    </label>
                  </header>
                  <p>{group.description}</p>
                  <span className={`agent-tool-status ${group.status}`}>
                    {statusLabels[group.status]}
                  </span>
                  {group.detail && <small>{group.detail}</small>}
                  {group.id === "web" && (
                    <div className="agent-tool-fields">
                      <label>
                        搜索服务凭证
                        <select
                          aria-label="搜索服务凭证"
                          value={draft.web_provider_id || ""}
                          disabled={pending}
                          onChange={(event) =>
                            update({
                              web_provider_id: event.target.value || null,
                            })
                          }
                        >
                          <option value="">选择已配置的智谱服务</option>
                          {environment.models
                            .filter((model) => model.providerId === "zhipu")
                            .map((model) => (
                              <option
                                key={model.providerId}
                                value={model.providerId}
                              >
                                {model.providerName}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        搜索引擎
                        <select
                          aria-label="搜索引擎"
                          value={draft.search_engine}
                          disabled={pending}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (
                              value === "search_std" ||
                              value === "search_pro" ||
                              value === "search_pro_sogou" ||
                              value === "search_pro_quark"
                            )
                              update({ search_engine: value });
                          }}
                        >
                          <option value="search_std">智谱基础搜索</option>
                          <option value="search_pro">智谱高级搜索</option>
                          <option value="search_pro_sogou">搜狗</option>
                          <option value="search_pro_quark">夸克</option>
                        </select>
                      </label>
                      <small>
                        复用模型设置中的智谱 Key，搜索按智谱工具服务计费。
                      </small>
                    </div>
                  )}
                  {group.id === "python" && (
                    <details>
                      <summary>运行环境</summary>
                      <p>
                        Python、pandas、NumPy 和 Matplotlib 随应用安装。
                        短计算最多 30 秒，研究脚本最多 120 秒，可随任务停止。
                      </p>
                      <p>脚本以当前用户权限在本机运行。</p>
                    </details>
                  )}
                  <details>
                    <summary>{group.tools.length} 个工具</summary>
                    <ul>
                      {group.tools.map((tool) => (
                        <li key={tool}>
                          <code>{tool}</code>
                        </li>
                      ))}
                    </ul>
                  </details>
                </section>
              );
            })}
          </div>
          <footer className="agent-tools-footer">
            {saved && <span role="status">已保存</span>}
            <button className="button primary" disabled={pending}>
              {pending ? "保存中" : "保存工具配置"}
            </button>
          </footer>
        </form>
      )}
    </section>
  );
}
