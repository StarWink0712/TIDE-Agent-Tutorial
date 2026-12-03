import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { useTrading } from "../model/TradingContext";

export default function TradingSettings() {
  const { activeAccount, settings, saveSettings } = useTrading();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="text-button" onClick={() => setOpen(true)}>
        交易设置
      </button>
      {open && (
        <SettingsEditor
          key={activeAccount.id}
          name={activeAccount.name}
          settings={settings}
          save={saveSettings}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function SettingsEditor({ name, settings, save, close }) {
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const [error, setError] = useState("");
  const preference = (key, value) =>
    setDraft({ ...draft, preferences: { ...draft.preferences, [key]: value } });
  const protect = (key, value) =>
    setDraft({ ...draft, protection: { ...draft.protection, [key]: value } });
  return (
    <Modal title="交易设置" close={close} className="trading-account-editor">
      <p className="trading-caption">{name}</p>
      <form
        className="trading-form"
        onSubmit={(event) => {
          event.preventDefault();
          const issue = save(draft);
          setError(issue);
          if (!issue) close();
        }}
      >
        <h3>填单偏好</h3>
        <div className="trading-form-grid">
          <label>
            默认手数
            <input
              type="number"
              min="1"
              step="1"
              value={draft.preferences.defaultVolume}
              onChange={(e) =>
                preference("defaultVolume", Number(e.target.value))
              }
            />
          </label>
          <label>
            限价取价
            <select
              value={draft.preferences.priceSource}
              onChange={(e) => preference("priceSource", e.target.value)}
            >
              <option value="last">最新价</option>
              <option value="opponent">对手一档</option>
              <option value="own">本方一档</option>
            </select>
          </label>
          <label>
            价格偏移 Tick
            <input
              type="number"
              step="1"
              value={draft.preferences.offsetTicks}
              onChange={(e) =>
                preference("offsetTicks", Number(e.target.value))
              }
            />
          </label>
        </div>
        <p className="trading-caption">正数加价，负数减价。</p>
        <h3>提交保护</h3>
        <div className="trading-checks">
          <label>
            <input
              type="checkbox"
              checked={draft.readOnly}
              onChange={(e) =>
                setDraft({ ...draft, readOnly: e.target.checked })
              }
            />
            只读模式 · 阻止报撤单
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.protection.allowOpen}
              onChange={(e) => protect("allowOpen", e.target.checked)}
            />
            允许开仓 · 关闭后仅允许平仓
          </label>
        </div>
        <div className="trading-form-grid">
          <label>
            单笔最大手数
            <input
              type="number"
              min="1"
              step="1"
              placeholder="不限"
              value={draft.protection.maxVolume ?? ""}
              onChange={(e) =>
                protect(
                  "maxVolume",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
            <small>超过上限阻止提交</small>
          </label>
          <label>
            日亏损提醒（元）
            <input
              type="number"
              min="0.01"
              step="0.01"
              placeholder="不提醒"
              value={draft.protection.dailyLossWarning ?? ""}
              onChange={(e) =>
                protect(
                  "dailyLossWarning",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
            <small>按快照净盈亏提醒，不阻止提交</small>
          </label>
        </div>
        {error && (
          <p className="trading-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button className="button primary">保存交易设置</button>
        </div>
      </form>
    </Modal>
  );
}
