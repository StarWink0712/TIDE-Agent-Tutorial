import { useRef, useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import ProviderMark from "./ProviderMark.jsx";
import {
  ConnectionBadge,
  ConnectionCheck,
  ConnectionFeedback,
} from "./ConnectionStatus.jsx";
import {
  createProviderDraft,
  validateProviderConfig,
} from "../model/providers";
export default function ProviderEditor({
  provider,
  draft,
  update,
  saved,
  onSave,
  isDefault,
  onDefault,
  persistent = false,
}) {
  const [showKey, setShowKey] = useState(false);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const form = useRef(null);
  const baseline = saved || createProviderDraft(provider);
  const dirty = Object.keys(draft).some((key) => draft[key] !== baseline[key]);
  const change = (key, value) => {
    update({ ...draft, [key]: value });
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFeedback("");
  };
  const check = async (save) => {
    const nextErrors = validateProviderConfig(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setFeedback("");
      form.current.elements.namedItem(Object.keys(nextErrors)[0]).focus();
      return;
    }
    if (!save) {
      setFeedback("配置字段检查通过。");
      return;
    }
    setSaving(true);
    try {
      const savedConfig = await onSave(draft);
      if (savedConfig) update(savedConfig);
      setFeedback(persistent ? "配置已保存。" : "配置已保存在本次会话中。");
    } catch (error) {
      setFeedback(error.message || "保存失败，请重试。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="provider-editor panel"
      aria-label={`${provider.name}配置`}
    >
      <header className="provider-editor-heading">
        <ProviderMark provider={provider} large />
        <div>
          <div className="provider-title">
            <h2>{provider.name}</h2>
            {isDefault && (
              <span className="provider-default-tag">默认服务</span>
            )}
          </div>
          <p>
            {provider.id === "custom"
              ? "填写自己的服务地址，选择对应的 API 协议。"
              : "管理服务地址、访问密钥与使用的模型。"}
          </p>
        </div>
        <ConnectionBadge id={`model:${provider.id}`} />
      </header>
      <ConnectionFeedback id={`model:${provider.id}`} />
      <form
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          check(true);
        }}
      >
        <div className="provider-form-body">
          <div className="provider-form-section">
            <span>连接配置</span>
          </div>
          <div className="provider-protocol">
            <span>API 协议</span>
            {provider.id === "custom" ? (
              <select
                aria-label="API 协议"
                value={draft.protocol}
                onChange={(event) => change("protocol", event.target.value)}
              >
                {["OpenAI 兼容", "Anthropic Messages", "Gemini 原生"].map(
                  (protocol) => (
                    <option key={protocol}>{protocol}</option>
                  ),
                )}
              </select>
            ) : (
              <span className="protocol-chip">
                <Icon name="plug" size={13} />
                {draft.protocol}
              </span>
            )}
          </div>
          <div className="config-field">
            <label htmlFor="provider-endpoint">
              API 地址<span>BASE URL</span>
            </label>
            <input
              id="provider-endpoint"
              name="endpoint"
              type="url"
              spellCheck={false}
              value={draft.endpoint}
              aria-invalid={!!errors.endpoint}
              aria-describedby={
                errors.endpoint ? "endpoint-error" : "endpoint-hint"
              }
              placeholder="https://api.example.com/v1"
              onChange={(event) => change("endpoint", event.target.value)}
            />
            {errors.endpoint ? (
              <p className="field-error" id="endpoint-error">
                {errors.endpoint}
              </p>
            ) : (
              <p id="endpoint-hint">
                填写服务的基础地址，不包含具体聊天请求路径。
              </p>
            )}
          </div>
          <div className="config-field">
            <label htmlFor="provider-key">
              API Key
              <Icon name="key" size={13} />
            </label>
            <div className="key-input">
              <input
                id="provider-key"
                name="apiKey"
                type={showKey ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                value={draft.apiKey}
                aria-invalid={!!errors.apiKey}
                aria-describedby={errors.apiKey ? "key-error" : "key-hint"}
                placeholder={
                  draft.hasKey ? "已配置，留空保持不变" : "填写 API Key"
                }
                onChange={(event) => change("apiKey", event.target.value)}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={showKey ? "隐藏密钥" : "显示密钥"}
                aria-pressed={showKey}
                onClick={() => setShowKey(!showKey)}
              >
                <Icon name={showKey ? "eye-off" : "eye"} size={17} />
              </button>
            </div>
            {errors.apiKey ? (
              <p className="field-error" id="key-error">
                {errors.apiKey}
              </p>
            ) : (
              <p id="key-hint">
                {persistent
                  ? draft.hasKey
                    ? "已配置密钥"
                    : "输入厂商提供的 API Key"
                  : "密钥仅在本次会话内保存，刷新后清空。"}
              </p>
            )}
          </div>
          <div className="config-field">
            <label htmlFor="provider-model">
              模型 ID<span>MODEL</span>
            </label>
            <input
              id="provider-model"
              name="modelId"
              list={`models-${provider.id}`}
              value={draft.modelId}
              spellCheck={false}
              aria-invalid={!!errors.modelId}
              aria-describedby={errors.modelId ? "model-error" : "model-hint"}
              placeholder="输入厂商提供的模型 ID"
              onChange={(event) => change("modelId", event.target.value)}
            />
            <datalist id={`models-${provider.id}`}>
              {provider.models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            {errors.modelId ? (
              <p className="field-error" id="model-error">
                {errors.modelId}
              </p>
            ) : (
              <p id="model-hint">以厂商提供的模型 ID 为准。</p>
            )}
          </div>
          {persistent && (
            <>
              <div className="config-field">
                <label htmlFor="provider-context">
                  输入上下文预算<span>TOKENS</span>
                </label>
                <input
                  id="provider-context"
                  type="number"
                  min="1024"
                  max="2000000"
                  placeholder="已知模型自动识别，自定义模型需填写"
                  value={draft.maxInputTokens || ""}
                  onChange={(event) =>
                    change(
                      "maxInputTokens",
                      event.target.value
                        ? Number(event.target.value)
                        : undefined,
                    )
                  }
                />
              </div>
              <label className="provider-default-row">
                <span>在本机保存 API Key</span>
                <input
                  type="checkbox"
                  checked={draft.rememberKey ?? true}
                  onChange={(event) =>
                    change("rememberKey", event.target.checked)
                  }
                />
              </label>
            </>
          )}
          <div className="provider-enable">
            <div>
              <strong>启用此服务</strong>
              <p>保存后允许将其选为默认服务</p>
            </div>
            <button
              type="button"
              className={`switch ${draft.enabled ? "on" : ""}`}
              role="switch"
              aria-checked={draft.enabled}
              aria-label="启用此服务"
              onClick={() => change("enabled", !draft.enabled)}
            >
              <span />
            </button>
          </div>
          <div className="provider-default-row">
            <div>
              <Icon name="star" size={16} />
              <span>{isDefault ? "当前默认服务" : "默认服务"}</span>
            </div>
            <button
              type="button"
              className="text-button"
              disabled={!saved?.enabled || dirty || isDefault}
              onClick={async () => {
                try {
                  await onDefault();
                } catch (error) {
                  setFeedback(error.message);
                }
              }}
            >
              {isDefault ? "已设为默认" : "设为默认"}
            </button>
          </div>
          <p className="default-hint">保存并启用配置后，可设为默认服务。</p>
          {feedback && (
            <div className="config-feedback" role="status">
              <Icon name="check" size={15} />
              <span>{feedback}</span>
            </div>
          )}
        </div>
        <footer className="provider-form-footer">
          <div>
            <button
              type="button"
              className="button secondary"
              onClick={() => check(false)}
            >
              <Icon name="check" size={15} />
              检查配置
            </button>
            <ConnectionCheck id={`model:${provider.id}`} disabled={dirty} />
          </div>
          <div>
            <span className="draft-state">
              {dirty ? "有未保存的修改" : saved ? "已保存" : "尚未保存"}
            </span>
            <button className="button primary" type="submit" disabled={saving}>
              {saving ? "保存中" : "保存配置"}
            </button>
          </div>
        </footer>
      </form>
    </section>
  );
}
