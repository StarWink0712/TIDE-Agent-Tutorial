import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { emptyAccountDraft, validateAccount } from "../model/trading";

export default function AccountEditor({ account, accounts, save, close }) {
  const [draft, setDraft] = useState(account || emptyAccountDraft);
  const [password, setPassword] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [error, setError] = useState("");
  const update = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setError("");
  };
  return (
    <Modal
      title={account ? "编辑交易账户" : "添加交易账户"}
      eyebrow="TRADING CONNECTION"
      close={close}
      closeLabel="关闭账户配置"
      className="trading-account-editor"
    >
      <form
        className="trading-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const issue = validateAccount(draft, accounts, account?.id);
          setError(issue);
          if (issue) return;
          save({
            ...draft,
            id: account?.id || crypto.randomUUID(),
            name: draft.name.trim(),
            broker: draft.broker.trim(),
            accountNumber: draft.accountNumber.trim(),
            frontUrl: draft.channel === "ctp" ? draft.frontUrl.trim() : "",
            brokerCode: draft.channel === "ctp" ? draft.brokerCode.trim() : "",
            appId: draft.channel === "ctp" ? draft.appId.trim() : "",
          });
        }}
      >
        <div className="trading-form-grid">
          <label>
            账户名称
            <input
              value={draft.name}
              maxLength={40}
              onChange={(event) => update("name", event.target.value)}
              placeholder="例如：日常交易账户"
            />
          </label>
          <label>
            账户类型
            <select
              value={draft.mode}
              onChange={(event) => update("mode", event.target.value)}
            >
              <option value="simulation">模拟账户</option>
              <option value="live">实盘账户</option>
            </select>
          </label>
          <label>
            期货公司 / 模拟服务
            <input
              value={draft.broker}
              maxLength={80}
              onChange={(event) => update("broker", event.target.value)}
              placeholder="填写开户公司或模拟服务"
            />
          </label>
          <label>
            资金账号
            <input
              value={draft.accountNumber}
              autoComplete="off"
              maxLength={80}
              onChange={(event) => update("accountNumber", event.target.value)}
              placeholder="交易账号"
            />
          </label>
        </div>
        <label>
          交易密码
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="连接账户时使用"
          />
        </label>
        <label>
          接入方式
          <select
            value={draft.channel}
            onChange={(event) => update("channel", event.target.value)}
          >
            <option value="relay">TqAccount 中继</option>
            <option value="ctp">CTP 直连</option>
          </select>
        </label>
        {draft.channel === "ctp" && (
          <div className="trading-connection-fields">
            <label>
              CTP 前置地址
              <input
                value={draft.frontUrl}
                onChange={(event) => update("frontUrl", event.target.value)}
                placeholder="tcp://host:port"
              />
            </label>
            <div className="trading-form-grid">
              <label>
                柜台代码
                <input
                  value={draft.brokerCode}
                  onChange={(event) => update("brokerCode", event.target.value)}
                />
              </label>
              <label>
                AppID
                <input
                  value={draft.appId}
                  onChange={(event) => update("appId", event.target.value)}
                />
              </label>
            </div>
            <label>
              AuthCode
              <input
                type="password"
                autoComplete="new-password"
                value={authCode}
                onChange={(event) => setAuthCode(event.target.value)}
              />
            </label>
            <p className="trading-caption">
              直连参数由期货公司提供，需要相应的 TqSdk 权限。
            </p>
          </div>
        )}
        {error && (
          <p className="trading-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <span className="trading-caption">交易服务未连接</span>
          <div className="trading-actions">
            <button
              type="button"
              className="button secondary"
              disabled
              title="账户连接服务尚未接入"
            >
              连接账户
            </button>
            <button type="submit" className="button primary">
              保存账户配置
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
