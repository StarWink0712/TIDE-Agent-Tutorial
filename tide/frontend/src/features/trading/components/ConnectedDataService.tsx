import { useState } from "react";
import { useDataService } from "../../settings/model/DataServiceContext";

const labels = {
  disconnected: "未连接",
  connecting: "连接中",
  connected: "已连接",
  disconnecting: "正在断开",
  failed: "连接失败",
};

export default function ConnectedDataService() {
  const service = useDataService();
  const [username, setUsername] = useState(service?.status?.username || "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(
    service?.status?.credentialStorage === "keyring",
  );
  const [notice, setNotice] = useState("");
  if (!service) return null;
  const saveCredentials = service.save;
  const { status, pending, checking, error } = service;
  const busy = pending || checking || !status;
  const active =
    status?.phase === "connected" ||
    status?.phase === "connecting" ||
    status?.phase === "disconnecting";
  const canConnect =
    status?.configured &&
    username === status.username &&
    !password &&
    !active &&
    !busy;
  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await saveCredentials({ username, password, remember })) {
      setPassword("");
      setNotice("账户配置已保存");
    }
  }
  return (
    <section
      className="trading-data-connection panel"
      aria-label="行情数据服务"
    >
      <div className="trading-section-heading">
        <div>
          <span className="eyebrow">MARKET DATA</span>
          <h2>天勤 / 快期数据服务</h2>
        </div>
        <span className={`connection-badge ${status?.phase || "disconnected"}`}>
          <span className="status-dot" />
          {status ? labels[status.phase] : "读取中"}
        </span>
      </div>
      <div className="trading-data-layout">
        <form className="trading-form" onSubmit={save}>
          <label>
            快期账户
            <input
              value={username}
              autoComplete="username"
              required
              disabled={active || busy}
              onChange={(event) => {
                setUsername(event.target.value);
                setNotice("");
              }}
              placeholder="手机号、邮箱或用户名"
            />
          </label>
          <label>
            快期密码
            <input
              value={password}
              type="password"
              autoComplete="current-password"
              required
              disabled={active || busy}
              onChange={(event) => {
                setPassword(event.target.value);
                setNotice("");
              }}
              placeholder="请输入密码"
            />
          </label>
          <label className="trading-credential-toggle">
            <input
              type="checkbox"
              checked={remember}
              disabled={active || busy}
              onChange={(event) => setRemember(event.target.checked)}
            />
            保存到系统凭证库
          </label>
          {(error || status?.message) && (
            <p role="alert" className="trading-error">
              {error || status?.message}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <div className="trading-actions">
            <button
              className="button primary"
              type="submit"
              disabled={busy || active || !username.trim() || !password}
            >
              保存数据账户
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={!canConnect}
              onClick={() => {
                setNotice("");
                void service.connect();
              }}
            >
              连接数据服务
            </button>
            {active && (
              <button
                className="button secondary"
                type="button"
                disabled={pending || status?.phase === "disconnecting"}
                onClick={() => {
                  void service.disconnect();
                }}
              >
                断开
              </button>
            )}
            <button
              className="text-button"
              type="button"
              disabled={pending || checking}
              onClick={() => {
                void service.refresh();
              }}
            >
              {checking ? "读取中…" : "刷新状态"}
            </button>
          </div>
        </form>
        <aside>
          <h3>连接信息</h3>
          <dl className="trading-definition">
            <div>
              <dt>行情连接</dt>
              <dd>{status ? labels[status.phase] : "读取中"}</dd>
            </div>
            <div>
              <dt>服务版本</dt>
              <dd>{status?.sdkVersion || "未安装"}</dd>
            </div>
            <div>
              <dt>合约目录</dt>
              <dd>
                {status?.phase === "connected"
                  ? `${status.catalogCount} 个合约`
                  : "未加载"}
              </dd>
            </div>
            <div>
              <dt>凭证保存</dt>
              <dd>
                {status?.credentialStorage === "keyring"
                  ? "系统凭证库"
                  : status?.credentialStorage === "session"
                    ? "本次会话"
                    : "未保存"}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  );
}
