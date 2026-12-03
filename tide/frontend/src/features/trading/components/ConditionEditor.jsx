import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { useMarketData } from "../../market/api/MarketDataContext";
import { useTrading } from "../model/TradingContext";
import { closeAvailability, splitClose } from "../model/trading";
import { preferencePrice } from "../model/protection";

export default function ConditionEditor({ rule, position, close }) {
  const { contracts, getOrderBook } = useMarketData();
  const { activeAccount, workspace, settings, saveCondition } = useTrading();
  const futures = contracts.filter((item) => item.kind === "future");
  const [symbol, setSymbol] = useState(
    rule?.draft.symbol || position?.symbol || futures[0]?.id || "",
  );
  const contract = futures.find((item) => item.id === symbol);
  const orders = workspace.orders.filter(
    (item) => item.accountId === activeAccount.id,
  );
  const makeDraft = (selected) => {
    const direction = position?.side === "BUY" ? "SELL" : "BUY";
    let offset = "OPEN";
    if (position) {
      offset = "CLOSE";
      if (splitClose(selected.exchangeId))
        offset = closeAvailability(position, "CLOSEYESTERDAY", orders)
          ? "CLOSEYESTERDAY"
          : "CLOSETODAY";
    }
    return {
      symbol: selected.id,
      direction,
      offset,
      price: preferencePrice(
        selected,
        getOrderBook(selected),
        direction,
        settings.preferences,
      ),
      volume: String(
        position
          ? closeAvailability(position, offset, orders)
          : settings.preferences.defaultVolume,
      ),
    };
  };
  const [draft, setDraft] = useState(
    () => rule?.draft || (contract && makeDraft(contract)),
  );
  const [name, setName] = useState(
    rule?.name || (position ? `${position.name}退出条件` : ""),
  );
  const [price, setPrice] = useState(
    String(rule?.triggers[0].price ?? contract?.price ?? ""),
  );
  const [operator, setOperator] = useState(rule?.triggers[0].operator || "gte");
  const [second, setSecond] = useState(rule?.triggers.length === 2);
  const [secondPrice, setSecondPrice] = useState(
    String(rule?.triggers[1]?.price ?? ""),
  );
  const [deadline, setDeadline] = useState(() => {
    const date = new Date(rule?.expiresAt || Date.now() + 86400000);
    return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 16);
  });
  const [error, setError] = useState("");
  const change = (key, value) => setDraft({ ...draft, [key]: value });
  const save = (status) => {
    if (!contract || !draft) return;
    let label = "价格条件";
    let reverseLabel = "价格条件";
    if (position) {
      const profitOperator = position.side === "BUY" ? "gte" : "lte";
      label = operator === profitOperator ? "止盈" : "止损";
      reverseLabel = label === "止盈" ? "止损" : "止盈";
    }
    const triggers = [
      {
        operator,
        price: Number(price),
        label,
      },
    ];
    if (second)
      triggers.push({
        operator: operator === "gte" ? "lte" : "gte",
        price: Number(secondPrice),
        label: reverseLabel,
      });
    const issue = saveCondition({
      id: rule?.id || crypto.randomUUID(),
      activationId: "",
      accountId: activeAccount.id,
      name,
      draft,
      triggers,
      positionId: rule?.positionId || position?.id || null,
      expiresAt: deadline ? `${deadline}:00+08:00` : "",
      status,
      triggerPrice: null,
      triggeredAt: null,
      orderId: null,
      message: "",
    });
    setError(issue);
    if (!issue) close();
  };
  return (
    <Modal
      title={position ? "设置止盈止损" : "价格条件单"}
      close={close}
      className="trading-account-editor trading-condition-editor"
    >
      <p className="trading-caption">
        {activeAccount.name}
        {position &&
          ` · ${position.side === "BUY" ? "多头" : "空头"} · 今仓 ${position.today} / 昨仓 ${position.yesterday}`}
      </p>
      {!contract || !draft ? (
        <p className="trading-error">该合约当前不可用。</p>
      ) : (
        <form
          className="trading-form"
          onSubmit={(e) => {
            e.preventDefault();
            save("pending");
          }}
        >
          <div className="trading-form-grid">
            <label>
              条件名称
              <input
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              条件合约
              <select
                disabled={!!position || !!rule?.positionId}
                value={symbol}
                onChange={(e) => {
                  const selected = futures.find(
                    (item) => item.id === e.target.value,
                  );
                  setSymbol(selected.id);
                  setDraft(makeDraft(selected));
                  setPrice(String(selected.price));
                  setSecondPrice("");
                }}
              >
                {futures.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} {item.code}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <h3>触发条件</h3>
          <div className="trading-form-grid">
            <label>
              触发方向
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
              >
                <option value="gte">最新价 ≥</option>
                <option value="lte">最新价 ≤</option>
              </select>
            </label>
            <label>
              触发价格
              <input
                type="number"
                step={contract.tick}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          </div>
          <div className="trading-checks">
            <label>
              <input
                type="checkbox"
                checked={second}
                onChange={(e) => setSecond(e.target.checked)}
              />
              添加互斥的反向退出条件
            </label>
          </div>
          {second && (
            <>
              <label>
                反向触发价格（{operator === "gte" ? "≤" : "≥"}）
                <input
                  type="number"
                  step={contract.tick}
                  value={secondPrice}
                  onChange={(e) => setSecondPrice(e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            截止时间（北京时间）
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          <h3>触发后限价委托</h3>
          <div className="trading-form-grid">
            <label>
              委托方向
              <select
                disabled={!!position || !!rule?.positionId}
                value={draft.direction}
                onChange={(e) => change("direction", e.target.value)}
              >
                <option value="BUY">买入</option>
                <option value="SELL">卖出</option>
              </select>
            </label>
            <label>
              委托开平
              <select
                value={draft.offset}
                onChange={(e) => change("offset", e.target.value)}
              >
                {!position && !rule?.positionId && (
                  <option value="OPEN">开仓</option>
                )}
                {splitClose(contract.exchangeId) ? (
                  <>
                    <option value="CLOSETODAY">平今</option>
                    <option value="CLOSEYESTERDAY">平昨</option>
                  </>
                ) : (
                  <option value="CLOSE">平仓</option>
                )}
              </select>
            </label>
            <label>
              委托限价
              <input
                type="number"
                step={contract.tick}
                value={draft.price}
                onChange={(e) => change("price", e.target.value)}
              />
            </label>
            <label>
              条件委托手数
              <input
                type="number"
                min="1"
                step="1"
                value={draft.volume}
                onChange={(e) => change("volume", e.target.value)}
              />
            </label>
          </div>
          {position && (
            <p className="trading-caption">
              当前可平 {closeAvailability(position, draft.offset, orders)} 手
            </p>
          )}
          {error && (
            <p className="trading-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button
              type="button"
              className="button secondary"
              onClick={() => save("draft")}
            >
              保存草稿
            </button>
            <button className="button primary">保存为待监控</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
