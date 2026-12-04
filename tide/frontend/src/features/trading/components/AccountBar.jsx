import { useTrading } from "../model/TradingContext";
import { accountModes, maskAccount } from "../model/trading";
import Icon from "../../../shared/ui/Icon.jsx";
import { ConnectionBadge } from "../../settings/components/ConnectionStatus.jsx";
import TradingSettings from "./TradingSettings.jsx";

export default function AccountBar({ manage, extra = null }) {
  const { workspace, activeAccount, selectAccount, setWorkspace } =
    useTrading();
  return (
    <div className="trading-account-bar">
      <label>
        当前账户
        <select
          aria-label="当前交易账户"
          value={activeAccount.id}
          onChange={(event) => selectAccount(event.target.value)}
        >
          {workspace.accounts.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
              {item.mode !== "preview" && ` · ${accountModes[item.mode]}`}
            </option>
          ))}
        </select>
      </label>
      {activeAccount.mode !== "preview" && (
        <>
          <span
            className={`trading-badge ${activeAccount.mode === "live" ? "live" : ""}`}
          >
            {accountModes[activeAccount.mode]}
          </span>
          <span className="trading-connection-status">
            <span className="status-dot muted" />
            <ConnectionBadge id={`account:${activeAccount.id}`} />
          </span>
        </>
      )}
      <label className="trading-readonly">
        <input
          type="checkbox"
          checked={workspace.readOnly}
          onChange={(event) =>
            setWorkspace((current) => ({
              ...current,
              readOnly: event.target.checked,
            }))
          }
        />
        只读模式
      </label>
      <TradingSettings />
      <button className="text-button" onClick={manage}>
        <Icon name="settings" size={14} />
        管理账户
      </button>
      {extra}
    </div>
  );
}

export function AccountStatus({ manage }) {
  const { activeAccount } = useTrading();
  return (
    <button
      className="trading-top-status"
      onClick={manage}
      aria-label="查看交易账户"
    >
      <Icon name="wallet" size={16} />
      <span>
        {activeAccount?.name || "未配置交易账户"}
        <small>
          {activeAccount && maskAccount(activeAccount.accountNumber)}
          {activeAccount && activeAccount.mode !== "preview" && (
            <>
              {" "}
              · <ConnectionBadge id={`account:${activeAccount.id}`} />
            </>
          )}
        </small>
      </span>
    </button>
  );
}
