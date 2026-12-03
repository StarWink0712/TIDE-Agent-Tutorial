import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice } from "../../../shared/lib/format";
import { useAlerts } from "../model/AlertsContext";
import { conditionLabel, dateInputValue } from "../model/rules";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";

export default function AlertEditor() {
  const { editor, setEditor, contracts, save, setDrawerTab } = useAlerts();
  const storage = useLocalConfig();
  const { rule, contract: origin, copy } = editor;
  const continuous = origin?.kind === "continuous";
  const [id] = useState(() => (!rule || copy ? crypto.randomUUID() : rule.id));
  const [name, setName] = useState(
    rule ? `${rule.name}${copy ? " 副本" : ""}`.slice(0, 40) : "",
  );
  const [symbol, setSymbol] = useState(
    rule?.symbol || (!continuous && origin?.id) || "",
  );
  const [operator, setOperator] = useState(rule?.operator || "gte");
  const [price, setPrice] = useState(
    rule
      ? String(rule.threshold)
      : origin && !continuous
        ? String(origin.price)
        : "",
  );
  const [expires, setExpires] = useState(() =>
    rule && !copy
      ? dateInputValue(rule.expiresAt)
      : dateInputValue(Date.now() + 86400000),
  );
  const [enabled, setEnabled] = useState(
    copy ? false : (rule?.enabled ?? true),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const contract = contracts.find(
    (item) => item.id === symbol && item.kind === "future",
  );
  const underlying = contracts.find((item) => item.id === origin?.underlyingId);
  const submit = async (event) => {
    event.preventDefault();
    if (continuous && !confirmed) {
      setError("请确认提醒使用的具体月份合约。");
      return;
    }
    if (!/^-?\d+(?:\.\d+)?$/.test(price.trim())) {
      setError("请输入有效的价格阈值。");
      return;
    }
    const expiresAt = `${expires}:00+08:00`;
    if (
      !Number.isFinite(Date.parse(expiresAt)) ||
      dateInputValue(expiresAt) !== expires
    ) {
      setError("请选择有效的截止时间。");
      return;
    }
    const issue = await save({
      id,
      activationId: "",
      name,
      symbol,
      operator,
      threshold: Number(price),
      expiresAt,
      enabled,
    });
    if (issue) {
      setError(issue);
      return;
    }
    setEditor(null);
    setDrawerTab("rules");
  };
  return (
    <Modal
      title={copy ? "复制提醒" : rule ? "编辑提醒" : "添加行情提醒"}
      eyebrow="PRICE ALERT"
      close={() => setEditor(null)}
      closeLabel="关闭提醒编辑器"
      className="alerts-editor"
    >
      <form onSubmit={submit} noValidate>
        <div className="alerts-editor-body">
          {continuous && (
            <div className="alerts-contract-confirm">
              <Icon name="info" size={17} />
              <div>
                <strong>
                  {origin.name} {origin.code} 是主连
                </strong>
                <p>
                  请选择固定月份合约
                  {underlying ? `，当前对应 ${underlying.code}` : ""}。
                </p>
              </div>
            </div>
          )}
          <label>
            提醒名称
            <input
              autoFocus
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：沪铜突破关注价"
            />
          </label>
          <label>
            月份合约
            <select
              value={symbol}
              onChange={(event) => {
                const next = contracts.find(
                  (item) => item.id === event.target.value,
                );
                setSymbol(event.target.value);
                setPrice(next ? String(next.price) : "");
                setConfirmed(false);
              }}
            >
              <option value="">选择具体月份合约</option>
              {contracts
                .filter((item) => item.kind === "future")
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name} {item.code}
                  </option>
                ))}
            </select>
          </label>
          {continuous && (
            <label className="alerts-checkbox">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={!contract}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              固定到选定月份，不随主力换月
            </label>
          )}
          <div className="alerts-condition-fields">
            <label>
              触发条件
              <select
                value={operator}
                onChange={(event) => setOperator(event.target.value)}
              >
                <option value="gte">最新价达到或高于</option>
                <option value="lte">最新价达到或低于</option>
              </select>
            </label>
            <label>
              价格阈值
              <input
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="输入价格"
              />
            </label>
          </div>
          {contract && (
            <div className="alerts-price-reference">
              <span>
                最新快照 {formatPrice(contract.price, contract.decimals)}
              </span>
              <span>最小变动 {contract.tick}</span>
            </div>
          )}
          <label>
            截止时间（北京时间）
            <input
              type="datetime-local"
              value={expires}
              onChange={(event) => setExpires(event.target.value)}
            />
          </label>
          <label className="alerts-checkbox">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            启用此提醒
          </label>
          <div className="alerts-rule-preview">
            <Icon name="bell" size={18} />
            <div>
              <strong>
                {contract ? `${contract.name} ${contract.code}` : "选择合约"}
              </strong>
              <p>
                最新价{conditionLabel(operator)} {price || "—"} · 单次触发
              </p>
            </div>
          </div>
          <p className="alerts-caption">
            触发后停止，需重新启用。监控状态可在提醒规则中查看。
          </p>
          {(error || storage.error) && (
            <p className="alerts-error" role="alert">
              {storage.error || error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button
            className="button secondary"
            type="button"
            onClick={() => setEditor(null)}
          >
            取消
          </button>
          <button
            className="button primary"
            type="submit"
            disabled={storage.blocked}
          >
            保存提醒
          </button>
        </div>
      </form>
    </Modal>
  );
}
