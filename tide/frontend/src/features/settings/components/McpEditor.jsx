import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { emptyMcpDraft, validateMcp } from "../model/mcp";

export default function McpEditor({ service, services, save, close }) {
  const [draft, setDraft] = useState(service || emptyMcpDraft);
  const [errors, setErrors] = useState({});
  const update = (key, value) => {
    setDraft((current) => ({
      ...current,
      [key]: value,
      ...(key === "auth" && value === "none" ? { token: "" } : {}),
    }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  return (
    <Modal
      title={service ? "编辑 MCP 服务" : "添加 MCP 服务"}
      close={close}
      closeLabel="关闭 MCP 编辑器"
      className="mcp-editor"
      eyebrow="TOOL CONNECTION"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const issues = validateMcp(draft, services, service?.id);
          setErrors(issues);
          if (!Object.keys(issues).length)
            save({ ...draft, id: service?.id || crypto.randomUUID() });
        }}
      >
        <label>
          服务名称
          <input
            autoFocus
            aria-label="MCP 服务名称"
            value={draft.name}
            maxLength={40}
            onChange={(event) => update("name", event.target.value)}
            placeholder="为这个服务命名"
          />
        </label>
        {errors.name && (
          <p role="alert" className="field-error">
            {errors.name}
          </p>
        )}
        <label>
          服务地址
          <input
            aria-label="MCP 服务地址"
            value={draft.url}
            onChange={(event) => update("url", event.target.value)}
            placeholder="https://your-server.example/mcp"
          />
        </label>
        {errors.url && (
          <p role="alert" className="field-error">
            {errors.url}
          </p>
        )}
        <div className="mcp-transport">
          <span>传输协议</span>
          <strong>Streamable HTTP</strong>
        </div>
        <label>
          认证方式
          <select
            aria-label="MCP 认证方式"
            value={draft.auth}
            onChange={(event) => update("auth", event.target.value)}
          >
            <option value="none">无需认证</option>
            <option value="bearer">Bearer Token</option>
          </select>
        </label>
        {draft.auth === "bearer" && (
          <>
            <label>
              Bearer Token
              <input
                aria-label="MCP Bearer Token"
                type="password"
                autoComplete="off"
                value={draft.token}
                onChange={(event) => update("token", event.target.value)}
                placeholder="输入访问令牌"
              />
            </label>
            {errors.token && (
              <p role="alert" className="field-error">
                {errors.token}
              </p>
            )}
          </>
        )}
        <label className="mcp-enable">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => update("enabled", event.target.checked)}
          />
          启用此配置
        </label>
        <div className="modal-footer">
          <span>配置与令牌仅保存在本次会话</span>
          <button className="button primary" type="submit">
            保存服务
          </button>
        </div>
      </form>
    </Modal>
  );
}
