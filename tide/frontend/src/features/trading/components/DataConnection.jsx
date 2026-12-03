import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import ConnectedDataService from "./ConnectedDataService";
import { useDataService } from "../../settings/model/DataServiceContext";
import { useTrading } from "../model/TradingContext";
import {
  ConnectionBadge,
  ConnectionCheck,
} from "../../settings/components/ConnectionStatus.jsx";

export default function DataConnection() {
  const service = useDataService();
  return service?.available ? (
    <ConnectedDataService key={service.status?.username || ""} />
  ) : (
    <PreviewDataConnection />
  );
}

function PreviewDataConnection() {
  const { dataUsername, setDataUsername } = useTrading();
  const [username, setUsername] = useState(dataUsername);
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  return (
    <section
      className="trading-data-connection panel"
      aria-label="行情数据服务"
    >
      <div className="trading-section-heading">
        <div>
          <h2>天勤 / 快期数据服务</h2>
        </div>
        <ConnectionBadge id="market" />
      </div>
      <div className="trading-data-layout">
        <form
          className="trading-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!username.trim()) {
              setError("请输入快期账户。");
              return;
            }
            setDataUsername(username.trim());
            setPassword("");
            setError("");
            setNotice("账户配置已保存，尚未连接数据服务。");
          }}
        >
          <label>
            快期账户
            <input
              value={username}
              autoComplete="off"
              onChange={(event) => {
                setUsername(event.target.value);
                setNotice("");
                setError("");
              }}
              placeholder="手机号、邮箱或用户名"
            />
          </label>
          <label>
            快期密码
            <input
              value={password}
              type="password"
              autoComplete="new-password"
              onChange={(event) => setPassword(event.target.value)}
              placeholder="请输入密码"
            />
          </label>
          {error && (
            <p role="alert" className="trading-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="trading-notice">
              {notice}
            </p>
          )}
          <div className="trading-actions">
            <button className="button primary" type="submit">
              保存数据账户
            </button>
            <button
              className="button secondary"
              type="button"
              disabled
              title="数据认证服务尚未接入"
            >
              登录数据服务
            </button>
            <ConnectionCheck id="market" disabled={username !== dataUsername} />
          </div>
        </form>
        <aside>
          <Icon name="plug" size={28} />
          <h3>连接与权限</h3>
          <dl className="trading-definition">
            <div>
              <dt>行情连接</dt>
              <dd>
                <ConnectionBadge id="market" />
              </dd>
            </div>
            <div>
              <dt>历史数据权限</dt>
              <dd>待认证</dd>
            </div>
            <div>
              <dt>服务版本</dt>
              <dd>待认证</dd>
            </div>
          </dl>
          <a
            href="https://account.shinnytech.com/"
            target="_blank"
            rel="noreferrer"
          >
            快期账户官网 <Icon name="arrow" size={13} />
          </a>
        </aside>
      </div>
    </section>
  );
}
